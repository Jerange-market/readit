"use client";

import { useEffect, useRef, useState } from "react";
import {
  TOAST_DISMISS_EVENT,
  TOAST_DURATION_MS,
  TOAST_EVENT,
  type ToastItem,
  type ToastTone,
} from "../lib/toast";

const TONE_STYLES: Record<ToastTone, {
  box: string;
  iconBox: string;
  eyebrow: string;
  text: string;
  close: string;
  progress: string;
  icon: string;
}> = {
  success: {
    box: "border-emerald-400/30 bg-[#071f1a]/95 shadow-[0_24px_70px_-18px_rgba(2,8,23,0.95),0_0_36px_-12px_rgba(52,211,153,0.35)]",
    iconBox: "bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/25",
    eyebrow: "text-emerald-300",
    text: "text-emerald-50",
    close: "text-emerald-200/70 hover:bg-emerald-400/10 hover:text-emerald-100",
    progress: "bg-emerald-400/70",
    icon: "M5 12.5 9.5 17 19 7.5",
  },
  error: {
    box: "border-rose-400/30 bg-[#250b13]/95 shadow-[0_24px_70px_-18px_rgba(2,8,23,0.95),0_0_36px_-12px_rgba(251,113,133,0.35)]",
    iconBox: "bg-rose-400/15 text-rose-300 ring-1 ring-rose-400/25",
    eyebrow: "text-rose-300",
    text: "text-rose-50",
    close: "text-rose-200/70 hover:bg-rose-400/10 hover:text-rose-100",
    progress: "bg-rose-400/70",
    icon: "M12 8v4.5M12 16h.01",
  },
  info: {
    box: "border-blue-400/30 bg-[#161d29]/95 shadow-[0_24px_70px_-18px_rgba(2,8,23,0.95),0_0_36px_-12px_rgba(96,165,250,0.35)]",
    iconBox: "bg-blue-400/15 text-blue-300 ring-1 ring-blue-400/25",
    eyebrow: "text-blue-300",
    text: "text-blue-50",
    close: "text-blue-200/70 hover:bg-blue-400/10 hover:text-blue-100",
    progress: "bg-blue-400/70",
    icon: "M12 11v5M12 8h.01",
  },
};

export default function ToastHost() {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastItem>).detail;
      if (!detail?.message) return;
      setToast({
        ...detail,
        tone: detail.tone ?? "success",
        durationMs: detail.durationMs ?? TOAST_DURATION_MS,
      });
    };
    const onDismiss = () => setToast(null);
    window.addEventListener(TOAST_EVENT, onToast);
    window.addEventListener(TOAST_DISMISS_EVENT, onDismiss);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      window.removeEventListener(TOAST_DISMISS_EVENT, onDismiss);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, toast.durationMs);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [toast]);

  const styles = toast ? TONE_STYLES[toast.tone] : null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="readit-toast-viewport pointer-events-none fixed inset-0 z-[200] flex items-end justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4"
    >
      {toast && styles && (
        <div
          key={toast.id}
          role={toast.tone === "error" ? "alert" : "status"}
          data-tone={toast.tone}
          className={`readit-toast pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-2xl border px-4 py-3.5 backdrop-blur-xl [animation:readit-toast-in_180ms_cubic-bezier(0.2,0.9,0.2,1)] ${styles.box}`}
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${styles.iconBox}`}
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                {toast.tone === "error" ? (
                  <>
                    <circle cx="12" cy="12" r="9" />
                    <path d={styles.icon} />
                  </>
                ) : toast.tone === "success" ? (
                  <path d={styles.icon} />
                ) : (
                  <>
                    <circle cx="12" cy="12" r="9" />
                    <path d={styles.icon} />
                  </>
                )}
              </svg>
            </span>
            <div className="min-w-0 flex-1">
              {toast.title && (
                <p className={`text-[10px] font-bold uppercase tracking-[0.18em] ${styles.eyebrow}`}>
                  {toast.title}
                </p>
              )}
              <p className={`text-sm font-semibold leading-5 ${styles.text}`}>
                {toast.message}
              </p>
              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    const action = toast.action;
                    setToast(null);
                    action?.onClick();
                  }}
                  className="readit-toast-action mt-2.5 rounded-lg border border-white/10 bg-white/[0.08] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/[0.15]"
                >
                  {toast.action.label}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className={`readit-toast-close -mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${styles.close}`}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <span
            aria-hidden="true"
            className={`readit-toast-progress absolute bottom-0 left-0 h-0.5 w-full origin-left ${styles.progress}`}
            style={{ animation: `readit-toast-progress ${toast.durationMs}ms linear forwards` }}
          />
        </div>
      )}
    </div>
  );
}
