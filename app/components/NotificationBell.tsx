"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import {
  BROWSER_NOTIFICATION_STORAGE_KEY,
  formatRelativeTime,
  groupNotifications,
  isImportantNotification,
  loadNotificationsPage,
  loadUnreadNotificationCount,
  type NotificationGroup,
  type UserNotification,
} from "../lib/notifications";
import NotificationMessage from "./NotificationMessage";

type ToastNotice = {
  id: string;
  message: string;
  href: string;
  unavailable: boolean;
};

export default function NotificationBell({ userId }: { userId: string }) {
  const router = useRouter();
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((notification: UserNotification) => {
    setToast({
      id: notification.id,
      message: notification.message,
      href: notification.href,
      unavailable: notification.unavailable,
    });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 7_000);
  }, []);

  const showBrowserNotification = useCallback((notification: UserNotification) => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (window.localStorage.getItem(BROWSER_NOTIFICATION_STORAGE_KEY) !== "1") return;
    if (window.Notification.permission !== "granted") return;
    if (!isImportantNotification(notification.notification_type)) return;

    try {
      const browserNotification = new window.Notification("ReadIt", {
        body: notification.message,
        icon: "/readit-logo-v2.png",
        tag: notification.id,
      });
      browserNotification.onclick = () => {
        window.focus();
        if (!notification.unavailable) window.location.assign(notification.href);
        browserNotification.close();
      };
    } catch {
      // Some browsers block constructing notifications outside a service worker.
    }
  }, []);

  const loadNotifications = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError("");

    const [pageResult, countResult] = await Promise.all([
      loadNotificationsPage(userId, 50, 0),
      loadUnreadNotificationCount(userId),
    ]);

    if (pageResult.error || countResult.error) {
      if (!silent) {
        setError(pageResult.error ?? countResult.error ?? "Could not load notifications.");
      }
      setLoading(false);
      return;
    }

    const rows = pageResult.notifications;
    if (initializedRef.current) {
      const fresh = rows.find((item) => !knownIdsRef.current.has(item.id) && !item.read_at);
      if (fresh) {
        showToast(fresh);
        showBrowserNotification(fresh);
      }
    }
    for (const row of rows) knownIdsRef.current.add(row.id);
    initializedRef.current = true;
    setNotifications(rows);
    setUnreadCount(countResult.count);
    setLoading(false);
  }, [showBrowserNotification, showToast, userId]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadNotifications(), 0);
    const refreshOnFocus = () => void loadNotifications(true);
    const refreshInterval = window.setInterval(() => void loadNotifications(true), 60_000);
    window.addEventListener("focus", refreshOnFocus);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(refreshInterval);
      window.removeEventListener("focus", refreshOnFocus);
    };
  }, [loadNotifications]);

  useEffect(() => {
    const channel = supabase
      .channel(`readit-notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void loadNotifications(true);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadNotifications, userId]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  useEffect(() => () => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
  }, []);

  const markGroupRead = async (group: NotificationGroup) => {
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

  const openGroup = async (group: NotificationGroup) => {
    const markedRead = await markGroupRead(group);
    if (!markedRead) return;
    if (group.unavailable) {
      setError("This book is no longer available.");
      return;
    }
    setOpen(false);
    router.push(group.href);
  };

  const markAllRead = async () => {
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
  };

  const openToast = async () => {
    if (!toast) return;
    const currentToast = toast;
    setToast(null);
    if (currentToast.unavailable) return;

    const wasUnread = notifications.some((item) => item.id === currentToast.id && !item.read_at);
    if (wasUnread) {
      const readAt = new Date().toISOString();
      const { error: updateError } = await supabase
        .from("notifications")
        .update({ read_at: readAt })
        .eq("id", currentToast.id)
        .eq("user_id", userId)
        .is("read_at", null);
      if (!updateError) {
        setNotifications((current) => current.map((item) => (
          item.id === currentToast.id ? { ...item, read_at: item.read_at ?? readAt } : item
        )));
        setUnreadCount((current) => Math.max(0, current - 1));
      }
    }
    router.push(currentToast.href);
  };

  const groups = useMemo(
    () => groupNotifications(notifications).slice(0, 12),
    [notifications],
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        aria-controls="readit-notifications"
        title="Notifications"
        onClick={() => {
          setOpen((current) => !current);
          if (!open) void loadNotifications(true);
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
          className="absolute right-0 z-[70] mt-2 max-h-[min(75vh,36rem)] w-[min(25rem,92vw)] overflow-y-auto rounded-2xl border border-white/10 bg-[#0b1b32]/95 p-3 text-slate-100 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl"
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

          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-2 py-2.5 text-xs">
            <Link href="/notifications" onClick={() => setOpen(false)} className="font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
              View all notifications
            </Link>
            <Link href="/notifications#preferences" onClick={() => setOpen(false)} className="font-semibold text-slate-400 transition hover:text-slate-200 hover:underline">
              Settings
            </Link>
          </div>

          {error && (
            <p role="alert" className="m-2 rounded-xl border border-rose-400/20 bg-rose-500/10 p-2.5 text-xs text-rose-200">
              {error}
            </p>
          )}
          {loading && notifications.length === 0 && <p className="p-4 text-sm text-slate-400">Loading notifications...</p>}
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
          {!loading && groups.length > 0 && (
            <ul className="divide-y divide-white/[0.06]">
              {groups.map((group) => (
                <li key={group.key}>
                  <button
                    type="button"
                    onClick={() => void openGroup(group)}
                    className={`my-1 block w-full rounded-xl px-3 py-3 text-left transition hover:bg-white/[0.055] ${
                      group.unreadCount > 0 ? "bg-blue-500/[0.08]" : ""
                    }`}
                  >
                    <span className="flex items-start gap-2.5">
                      {group.unreadCount > 0 && (
                        <span
                          aria-label="Unread"
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-400 shadow-[0_0_10px_rgba(96,165,250,0.9)]"
                        />
                      )}
                      <span className="min-w-0">
                        <NotificationMessage group={group} unread={group.unreadCount > 0} />
                        {group.unavailable && (
                          <span className="mt-1 block text-xs font-medium text-amber-300">
                            This book is no longer available.
                          </span>
                        )}
                        <time
                          className="mt-1 block text-xs text-slate-500"
                          dateTime={group.latest.created_at}
                          title={new Date(group.latest.created_at).toLocaleString()}
                        >
                          {formatRelativeTime(group.latest.created_at)}
                        </time>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-[90] w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-blue-400/25 bg-[#0b1b32]/95 p-4 text-slate-100 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl"
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-300">New notification</p>
          <p className="mt-1.5 text-sm leading-5 text-slate-100">{toast.message}</p>
          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
            >
              Dismiss
            </button>
            {!toast.unavailable && (
              <button
                type="button"
                onClick={() => void openToast()}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-500"
              >
                View
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
