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

export function friendlyErrorMessage(message: string, fallback = "Something went wrong. Please try again.") {
  const normalized = message.trim();
  if (!normalized) return fallback;
  const lower = normalized.toLowerCase();
  if (
    lower.includes("row-level security policy")
    || lower.includes("permission denied")
    || lower.includes("not authorized")
    || lower.includes("jwt")
    || lower.includes("schema cache")
    || lower.includes("could not find a relationship")
    || lower.includes("does not exist")
    || lower.includes("violates")
    || lower.includes("duplicate key")
    || lower.includes("invalid input syntax")
    || lower.includes("null value in column")
  ) {
    return fallback;
  }
  if (
    lower.includes("failed to fetch")
    || lower.includes("networkerror")
    || lower.includes("load failed")
    || lower.includes("network request failed")
  ) {
    return "Could not connect. Check your connection and try again.";
  }
  return normalized;
}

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

export function showErrorToast(message: string, fallback?: string) {
  showToast(friendlyErrorMessage(message, fallback), { tone: "error" });
}

export function dismissToast() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(TOAST_DISMISS_EVENT));
}
