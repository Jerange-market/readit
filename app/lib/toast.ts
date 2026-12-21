export type ToastTone = "success" | "error" | "info";

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type ToastOptions = {
  tone?: ToastTone;
  durationMs?: number;
  title?: string;
  action?: ToastAction;
};

export type ToastItem = {
  id: string;
  message: string;
  tone: ToastTone;
  durationMs: number;
  title?: string;
  action?: ToastAction;
};

export const TOAST_EVENT = "readit-toast";
export const TOAST_DISMISS_EVENT = "readit-toast-dismiss";
export const TOAST_DURATION_MS = 15_000;

export function showToast(message: string, options: ToastOptions = {}) {
  if (typeof window === "undefined" || !message.trim()) return;
  const item: ToastItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    message,
    tone: options.tone ?? "success",
    durationMs: options.durationMs ?? TOAST_DURATION_MS,
    title: options.title,
    action: options.action,
  };
  window.dispatchEvent(new CustomEvent<ToastItem>(TOAST_EVENT, { detail: item }));
}

export function dismissToast() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(TOAST_DISMISS_EVENT));
}
