export const TERMS_VERSION = "readit-terms-2026-12-12-v2";
export const PRIVACY_VERSION = "readit-privacy-2026-12-12-v2";
export const AGE_CONFIRMATION_VERSION = "age-13-v1";

export function authRedirectUrl(path: string) {
  return new URL(path, window.location.origin).toString();
}

export function safeAuthNextPath(value: string | null) {
  if (!value) return "/me";
  try {
    const target = new URL(value, window.location.origin);
    if (target.origin !== window.location.origin || target.pathname.startsWith("/auth/")) return "/me";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/me";
  }
}

export function friendlyAuthError(message: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes("database error saving new user")
    || normalized.includes("could not create the account profile")
    || normalized.includes("could not assign a unique profile username")
    || normalized.includes("age confirmation is required")
    || normalized.includes("terms of use is required")
    || normalized.includes("privacy notice is required")) {
    return "Account creation hit a Supabase database setup error. Changing your username will not fix this; check Supabase Postgres logs for the signup trigger error.";
  }
  if (normalized.includes("terms acceptance is missing or outdated")) {
    return "Please review and accept the current Terms of Use before creating your account.";
  }
  if (normalized.includes("privacy acceptance is missing or outdated")) {
    return "Please review and accept the current Privacy Notice before creating your account.";
  }
  if (normalized.includes("email not confirmed")) {
    return "Verify your email address before logging in.";
  }
  if (normalized.includes("invalid login credentials")) {
    return "The email or password is incorrect.";
  }
  if (normalized.includes("rate limit") || normalized.includes("too many requests")) {
    return "Too many attempts. Wait a moment and try again.";
  }
  return message;
}
