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
    const [listResult, countResult] = await Promise.all([
      supabase.from("notifications")
        .select("id, message, href, created_at, read_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase.from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("read_at", null),
    ]);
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
    setNotifications((listResult.data ?? []) as UserNotification[]);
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
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-orange-50 hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-[10px] font-bold leading-4 text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section id="readit-notifications" aria-label="Notifications"
          className="absolute right-0 z-[70] mt-2 max-h-[min(75vh,34rem)] w-[min(23rem,90vw)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-2 pb-3">
            <div>
              <h2 className="font-bold text-slate-900">Notifications</h2>
              <p className="text-xs text-slate-500">{unreadCount} unread</p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button type="button" onClick={() => void markAllRead()}
                  className="text-xs font-semibold text-blue-700 hover:underline">
                  Mark all read
                </button>
              )}
              <button type="button" aria-label="Close notifications" onClick={() => setOpen(false)}
                className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">×</button>
            </div>
          </div>

          {error && <p role="alert" className="m-2 rounded-lg bg-red-50 p-2 text-xs text-red-800">{error}</p>}
          {loading && <p className="p-4 text-sm text-slate-500">Loading notifications...</p>}
          {!loading && notifications.length === 0 && (
            <p className="p-5 text-center text-sm text-slate-500">You’re all caught up.</p>
          )}
          {!loading && notifications.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {notifications.map((notification) => (
                <li key={notification.id}>
                  <button type="button" onClick={() => void openNotification(notification)}
                    className={`block w-full rounded-lg px-3 py-3 text-left hover:bg-slate-50 ${notification.read_at ? "" : "bg-orange-50/70"}`}>
                    <span className="flex items-start gap-2">
                      {!notification.read_at && <span aria-label="Unread" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-orange-600" />}
                      <span>
                        <span className="block text-sm text-slate-800">{notification.message}</span>
                        <time className="mt-1 block text-xs text-slate-500" dateTime={notification.created_at}>
                          {new Date(notification.created_at).toLocaleString()}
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
    </div>
  );
}
