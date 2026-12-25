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
    || normalized.includes("acceptance of the current terms")
    || normalized.includes("terms of use is required")
    || normalized.includes("privacy notice is required")) {
    return "Account creation is blocked by a Supabase database setup issue. Apply supabase/migrations/202612140002_signup_repair.sql in the Supabase SQL Editor, then try again.";
  }
  if (normalized.includes("terms acceptance is missing or outdated")) {
    return "Please review and accept the current Terms & Conditions before creating your account.";
  }
  if (normalized.includes("privacy acceptance is missing or outdated")) {
    return "Please review and accept the current Privacy Policy before creating your account.";
  }
  if (normalized.includes("email not confirmed")) {
    return "Verify your email address before logging in.";
  }
  if (normalized.includes("invalid login credentials")) {
    return "The email or password is incorrect.";
  }
  if (
    normalized.includes("error sending recovery email")
    || normalized.includes("error sending email")
    || normalized.includes("over_email_send_rate_limit")
    || normalized.includes("email rate limit exceeded")
  ) {
    return "Password reset email is temporarily unavailable. Create a new account instead, or ask the site owner to configure custom email delivery.";
  }
  if (normalized.includes("rate limit") || normalized.includes("too many requests")) {
    return "Supabase is rate-limiting signup emails. Stop retrying and wait about an hour. For reliable testing, configure custom SMTP in Supabase Auth settings.";
  }
  return message;
}
