"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import {
  NOTIFICATION_FILTERS,
  filterNotifications,
  formatRelativeTime,
  groupNotifications,
  loadNotificationsPage,
  loadUnreadNotificationCount,
  type NotificationFilter,
  type NotificationGroup,
  type UserNotification,
} from "../lib/notifications";
import NotificationMessage from "./NotificationMessage";
import { showToast } from "../lib/toast";

const PAGE_SIZE = 50;

export default function NotificationsCenter() {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [error, setError] = useState("");
  const loadedLimitRef = useRef(PAGE_SIZE);

  const loadFirstPage = useCallback(async (userIdToLoad: string, limit = PAGE_SIZE) => {
    setLoading(true);
    setError("");
    const [pageResult, countResult] = await Promise.all([
      loadNotificationsPage(userIdToLoad, limit, 0),
      loadUnreadNotificationCount(userIdToLoad),
    ]);
    if (pageResult.error || countResult.error) {
      setError(pageResult.error ?? countResult.error ?? "Could not load notifications.");
      setLoading(false);
      return;
    }
    loadedLimitRef.current = limit;
    setNotifications(pageResult.notifications);
    setUnreadCount(countResult.count);
    setHasMore(pageResult.notifications.length === limit);
    setLoading(false);
  }, []);

  const reloadLoaded = useCallback(async (userIdToLoad: string) => {
    const limit = Math.max(PAGE_SIZE, loadedLimitRef.current);
    const [pageResult, countResult] = await Promise.all([
      loadNotificationsPage(userIdToLoad, limit, 0),
      loadUnreadNotificationCount(userIdToLoad),
    ]);
    if (pageResult.error || countResult.error) return;
    setNotifications(pageResult.notifications);
    setUnreadCount(countResult.count);
    setHasMore(pageResult.notifications.length === limit);
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        setError(authError.message);
        setSignedIn(false);
        setLoading(false);
        return;
      }
      if (!authData.user) {
        setSignedIn(false);
        setLoading(false);
        return;
      }
      setUserId(authData.user.id);
      setSignedIn(true);
      await loadFirstPage(authData.user.id);
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadFirstPage]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`readit-notifications-page-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void reloadLoaded(userId);
        },
      )
      .subscribe();
    const refresh = () => void reloadLoaded(userId);
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      void supabase.removeChannel(channel);
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [reloadLoaded, userId]);

  const loadMore = async () => {
    if (!userId || loadingMore) return;
    setLoadingMore(true);
    setError("");
    const offset = loadedLimitRef.current;
    const { notifications: more, error: moreError } = await loadNotificationsPage(userId, PAGE_SIZE, offset);
    setLoadingMore(false);
    if (moreError) {
      setError(moreError);
      return;
    }
    loadedLimitRef.current = offset + PAGE_SIZE;
    setNotifications((current) => {
      const existing = new Set(current.map((item) => item.id));
      return [...current, ...more.filter((item) => !existing.has(item.id))];
    });
    setHasMore(more.length === PAGE_SIZE);
  };

  const markGroupRead = async (group: NotificationGroup) => {
    if (!userId) return false;
    const unreadIds = group.items.filter((item) => !item.read_at).map((item) => item.id);
    if (unreadIds.length === 0) return true;
    const readAt = new Date().toISOString();
    const { error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: readAt })
      .in("id", unreadIds)
      .eq("user_id", userId);
    if (updateError) {
      setError(updateError.message);
      return false;
    }
    setNotifications((current) => current.map((item) => (
      unreadIds.includes(item.id) ? { ...item, read_at: readAt } : item
    )));
    setUnreadCount((current) => Math.max(0, current - unreadIds.length));
    return true;
  };

  const markGroupUnread = async (group: NotificationGroup) => {
    if (!userId) return;
    const readIds = group.items.filter((item) => item.read_at).map((item) => item.id);
    if (readIds.length === 0) return;
    const { error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: null })
      .in("id", readIds)
      .eq("user_id", userId);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setNotifications((current) => current.map((item) => (
      readIds.includes(item.id) ? { ...item, read_at: null } : item
    )));
    setUnreadCount((current) => current + readIds.length);
  };

  const openGroup = async (group: NotificationGroup) => {
    const markedRead = await markGroupRead(group);
    if (!markedRead) return;
    if (group.unavailable) {
      showToast("This book is no longer available.", { tone: "info" });
      return;
    }
    router.push(group.href);
  };

  const toggleGroupRead = async (group: NotificationGroup) => {
    if (group.unreadCount > 0) {
      await markGroupRead(group);
    } else {
      await markGroupUnread(group);
    }
  };

  const deleteGroup = async (group: NotificationGroup) => {
    if (!userId) return;
    const ids = group.items.map((item) => item.id);
    const unreadDeleted = group.items.filter((item) => !item.read_at).length;
    if (ids.length > 1 && !window.confirm("Delete these notifications?")) return;
    const { error: deleteError } = await supabase
      .from("notifications")
      .delete()
      .in("id", ids)
      .eq("user_id", userId);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setNotifications((current) => current.filter((item) => !ids.includes(item.id)));
    setUnreadCount((current) => Math.max(0, current - unreadDeleted));
    showToast(ids.length > 1 ? "Notifications deleted." : "Notification deleted.");
  };

  const markAllRead = async () => {
    if (!userId) return;
    const readAt = new Date().toISOString();
    const { error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: readAt })
      .eq("user_id", userId)
      .is("read_at", null);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setNotifications((current) => current.map((item) => ({ ...item, read_at: item.read_at ?? readAt })));
    setUnreadCount(0);
    showToast("All notifications marked as read.");
  };

  const clearRead = async () => {
    if (!userId) return;
    const readCount = notifications.filter((item) => item.read_at).length;
    if (readCount === 0) return;
    if (!window.confirm("Delete all read notifications?")) return;
    const { error: deleteError } = await supabase
      .from("notifications")
      .delete()
      .eq("user_id", userId)
      .not("read_at", "is", null);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setNotifications((current) => current.filter((item) => !item.read_at));
    showToast("Read notifications cleared.");
  };

  const groups = useMemo(
    () => groupNotifications(filterNotifications(notifications, filter)),
    [filter, notifications],
  );

  if (loading && signedIn === null) {
    return (
      <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-100 sm:px-8">
        <p className="text-slate-400">Loading notifications...</p>
      </main>
    );
  }

  if (!signedIn) {
    return (
      <main className="mx-auto min-h-[70vh] max-w-4xl px-4 py-10 text-slate-100">
        <h1 className="text-3xl font-bold text-white">Notifications</h1>
        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
        {!error && <p className="mt-3 text-slate-400">Log in to see your notifications.</p>}
        <Link href="/login" className="mt-4 inline-block font-semibold text-blue-300 hover:text-blue-200 hover:underline">
          Log in
        </Link>
      </main>
    );
  }

  const readCount = notifications.filter((item) => item.read_at).length;

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-100 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Notifications</h1>
          <p className="mt-2 text-slate-400">
            {unreadCount > 0 ? `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}.` : "You’re all caught up."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void markAllRead()}
            disabled={unreadCount === 0}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            Mark all read
          </button>
          <button
            type="button"
            onClick={() => void clearRead()}
            disabled={readCount === 0}
            className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3.5 py-2 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear read
          </button>
        </div>
      </div>

      {error && <p role="alert" className="mt-5 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}

      <nav aria-label="Notification filters" className="mt-6 flex flex-wrap gap-2">
        {NOTIFICATION_FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            aria-current={filter === item.key ? "page" : undefined}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              filter === item.key
                ? "border-blue-400/30 bg-blue-500/15 text-blue-200"
                : "border-white/10 bg-white/[0.035] text-slate-300 hover:bg-white/[0.07] hover:text-white"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {loading ? (
        <p className="mt-6 text-sm text-slate-400">Loading notifications...</p>
      ) : groups.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 text-sm text-slate-400 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur">
          {filter === "unread" ? "No unread notifications." : "No notifications in this view."}
        </p>
      ) : (
        <ul className="mt-5 space-y-3">
          {groups.map((group) => (
            <li
              key={group.key}
              className={`rounded-2xl border p-4 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur ${
                group.unreadCount > 0
                  ? "border-blue-400/20 bg-blue-500/[0.06]"
                  : "border-white/10 bg-[#0b1b32]/75"
              }`}
            >
              <div className="flex items-start gap-3">
                {group.unreadCount > 0 && (
                  <span aria-label="Unread" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-blue-400 shadow-[0_0_10px_rgba(96,165,250,0.9)]" />
                )}
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => void openGroup(group)}
                    className="block w-full text-left"
                  >
                    <NotificationMessage group={group} unread={group.unreadCount > 0} />
                    {group.unavailable && (
                      <span className="mt-1.5 block text-xs font-medium text-amber-300">
                        This book is no longer available.
                      </span>
                    )}
                    <time
                      className="mt-1.5 block text-xs text-slate-500"
                      dateTime={group.latest.created_at}
                      title={new Date(group.latest.created_at).toLocaleString()}
                    >
                      {formatRelativeTime(group.latest.created_at)} · {new Date(group.latest.created_at).toLocaleString()}
                    </time>
                  </button>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => void toggleGroupRead(group)}
                    className="rounded-lg border border-white/10 bg-white/[0.035] px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
                  >
                    {group.unreadCount > 0 ? "Mark read" : "Mark unread"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteGroup(group)}
                    className="rounded-lg border border-rose-400/15 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {hasMore && !loading && (
        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-wait disabled:opacity-50"
          >
            {loadingMore ? "Loading..." : "Load more"}
          </button>
        </div>
      )}
    </main>
  );
}
