"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";

type UserNotification = {
  id: string;
  message: string;
  href: string;
  created_at: string;
  read_at: string | null;
  actor_id?: string | null;
  actor_name?: string | null;
  notification_type: string;
};

type NotificationProfileRow = {
  user_id: string;
  username: string | null;
  display_name: string | null;
};

export default function NotificationBell({ userId }: { userId: string }) {
  const router = useRouter();
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError("");
    const baseColumns = "id, message, href, created_at, read_at, notification_type, actor_id";
    const countPromise = supabase.from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("read_at", null);

    let listResult: { data: unknown; error: { code?: string; message: string } | null } = await supabase.from("notifications")
      .select(`${baseColumns}, actor_name`)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (listResult.error && (
      listResult.error.code === "42703"
      || listResult.error.message.toLowerCase().includes("actor_name")
    )) {
      listResult = await supabase.from("notifications")
        .select(baseColumns)
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20);
    }
    const countResult = await countPromise;

    if (listResult.error || countResult.error) {
      const setupError = listResult.error?.code === "PGRST205"
        || listResult.error?.code === "42P01"
        || countResult.error?.code === "PGRST205"
        || countResult.error?.code === "42P01";
      if (setupError) {
        setError("");
        setNotifications([]);
        setUnreadCount(0);
      } else {
        setError(listResult.error?.message ?? countResult.error?.message ?? "Could not load notifications.");
      }
      setLoading(false);
      return;
    }

    let rows: UserNotification[] = ((listResult.data ?? []) as UserNotification[]).map((item) => ({
      ...item,
      actor_name: item.actor_name?.trim() || null,
      actor_id: item.actor_id ?? null,
    }));

    const unresolvedActorIds = Array.from(new Set(
      rows
        .filter((item) => !item.actor_name && item.actor_id)
        .map((item) => item.actor_id as string)
    ));
    const actorNames = new Map<string, string>();
    if (unresolvedActorIds.length > 0) {
      const { data: profileRows, error: profileError } = await supabase
        .from("profiles")
        .select("user_id, username, display_name")
        .in("user_id", unresolvedActorIds);
      if (!profileError) {
        for (const profile of (profileRows ?? []) as NotificationProfileRow[]) {
          actorNames.set(
            profile.user_id,
            profile.display_name?.trim() || (profile.username ? `@${profile.username}` : "A reader")
          );
        }
      }
    }

    const likeWorkIds = Array.from(new Set(
      rows
        .filter((item) => item.notification_type === "like")
        .map((item) => item.href.match(/^\/works\/([^/?#]+)/)?.[1] ?? null)
        .filter((id): id is string => Boolean(id))
    ));
    const workTitles = new Map<string, string>();
    if (likeWorkIds.length > 0) {
      const { data: workRows, error: workError } = await supabase
        .from("works")
        .select("id, title")
        .in("id", likeWorkIds);
      if (!workError) {
        for (const work of (workRows ?? []) as Array<{ id: string; title: string }>) {
          workTitles.set(work.id, work.title);
        }
      }
    }

    rows = rows.map((item) => {
      const actorName = item.actor_name || (item.actor_id ? actorNames.get(item.actor_id) : null) || null;
      let message = item.message;
      if (actorName && item.notification_type === "follow") {
        message = `${actorName} started following you.`;
      } else if (actorName && item.notification_type === "like") {
        const workId = item.href.match(/^\/works\/([^/?#]+)/)?.[1];
        const workTitle = workId ? workTitles.get(workId) : null;
        message = workTitle ? `${actorName} liked “${workTitle}”.` : `${actorName} liked your book.`;
      } else if (actorName && item.notification_type === "review") {
        message = `${actorName} left feedback on your book.`;
      }
      return { ...item, actor_name: actorName, message };
    });

    setNotifications(rows);
    setUnreadCount(countResult.count ?? 0);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadNotifications(), 0);
    const refreshOnFocus = () => void loadNotifications();
    const refreshInterval = window.setInterval(() => void loadNotifications(), 60_000);
    window.addEventListener("focus", refreshOnFocus);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(refreshInterval);
      window.removeEventListener("focus", refreshOnFocus);
    };
  }, [loadNotifications]);

  const markRead = async (notification: UserNotification) => {
    if (notification.read_at) return true;
    const readAt = new Date().toISOString();
    const { error: updateError } = await supabase.from("notifications")
      .update({ read_at: readAt })
      .eq("id", notification.id)
      .eq("user_id", userId);
    if (updateError) {
      setError(updateError.message);
      return false;
    }
    setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, read_at: readAt } : item));
    setUnreadCount((current) => Math.max(0, current - 1));
    return true;
  };

  const openNotification = async (notification: UserNotification) => {
    const markedRead = await markRead(notification);
    if (!markedRead) return;
    setOpen(false);
    router.push(notification.href);
  };

  const markAllRead = async () => {
    const readAt = new Date().toISOString();
    const { error: updateError } = await supabase.from("notifications")
      .update({ read_at: readAt })
      .eq("user_id", userId)
      .is("read_at", null);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setNotifications((current) => current.map((item) => ({ ...item, read_at: item.read_at ?? readAt })));
    setUnreadCount(0);
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        aria-controls="readit-notifications"
        title="Notifications"
        onClick={() => {
          setOpen((current) => !current);
          if (!open) void loadNotifications();
        }}
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-xl border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
          open
            ? "border-blue-400/30 bg-blue-500/15 text-blue-200"
            : "border-white/10 bg-white/[0.035] text-slate-300 hover:bg-white/[0.075] hover:text-white"
        }`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-gradient-to-br from-blue-500 to-cyan-400 px-1 text-[10px] font-bold leading-4 text-white shadow-[0_0_12px_rgba(56,189,248,0.75)]">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section
          id="readit-notifications"
          aria-label="Notifications"
          className="absolute right-0 z-[70] mt-2 max-h-[min(75vh,34rem)] w-[min(23rem,90vw)] overflow-y-auto rounded-2xl border border-white/10 bg-[#0b1b32]/95 p-3 text-slate-100 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-2 pb-3">
            <div>
              <h2 className="font-bold text-white">Notifications</h2>
              <p className="text-xs text-slate-400">{unreadCount} unread</p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="text-xs font-semibold text-blue-300 transition hover:text-blue-200 hover:underline"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                aria-label="Close notifications"
                onClick={() => setOpen(false)}
                className="rounded-lg px-2 py-1 text-slate-400 transition hover:bg-white/[0.07] hover:text-white"
              >
                ×
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="m-2 rounded-xl border border-rose-400/20 bg-rose-500/10 p-2.5 text-xs text-rose-200">
              {error}
            </p>
          )}
          {loading && <p className="p-4 text-sm text-slate-400">Loading notifications...</p>}
          {!loading && notifications.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-400">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                  <path d="M10 21h4" />
                </svg>
              </span>
              <p className="text-sm text-slate-400">You’re all caught up.</p>
            </div>
          )}
          {!loading && notifications.length > 0 && (
            <ul className="divide-y divide-white/[0.06]">
              {notifications.map((notification) => {
                const message = notification.message;
                return (
                  <li key={notification.id}>
                  <button
                    type="button"
                    onClick={() => void openNotification(notification)}
                    className={`my-1 block w-full rounded-xl px-3 py-3 text-left transition hover:bg-white/[0.055] ${
                      notification.read_at ? "" : "bg-blue-500/[0.08]"
                    }`}
                  >
                    <span className="flex items-start gap-2.5">
                      {!notification.read_at && (
                        <span
                          aria-label="Unread"
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-400 shadow-[0_0_10px_rgba(96,165,250,0.9)]"
                        />
                      )}
                      <span className="min-w-0">
                        <span className={`block text-sm leading-5 ${notification.read_at ? "text-slate-300" : "font-medium text-white"}`}>
                          {message}
                        </span>
                        <time className="mt-1 block text-xs text-slate-500" dateTime={notification.created_at}>
                          {new Date(notification.created_at).toLocaleString()}
                        </time>
                      </span>
                    </span>
                  </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
