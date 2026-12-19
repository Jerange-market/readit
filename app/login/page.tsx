"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "../supabase";
import { useRouter } from "next/navigation";
import { authRedirectUrl, friendlyAuthError, safeAuthNextPath } from "../authConfig";
import AuthShell from "../components/AuthShell";

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [unverifiedEmail, setUnverifiedEmail] = useState(false);
  const [notice, setNotice] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setNotice("");
    setUnverifiedEmail(false);
    setLoading(true);

    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: identifier.trim(),
        password,
      });

      if (authError) {
        const unverified = authError.message.toLowerCase().includes("email not confirmed");
        setUnverifiedEmail(unverified);
        setErrorMsg(unverified ? "Verify your email address before logging in." : friendlyAuthError(authError.message));
      } else {
        const nextPath = new URLSearchParams(window.location.search).get("next");
        router.push(nextPath ? safeAuthNextPath(nextPath) : "/");
        router.refresh();
      }
    } catch (loginError) {
      setErrorMsg(loginError instanceof Error ? loginError.message : "Could not log in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const resendVerification = async () => {
    if (!identifier.trim()) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: identifier.trim(),
        options: { emailRedirectTo: authRedirectUrl("/auth/callback?next=/me") },
      });
      if (error) {
        setErrorMsg(friendlyAuthError(error.message));
        return;
      }
      setNotice("If the account needs verification, a new link has been sent.");
      setUnverifiedEmail(false);
    } catch (resendError) {
      setErrorMsg(resendError instanceof Error ? resendError.message : "Could not resend the verification email.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <section className="rounded-[1.75rem] border border-white/10 bg-[#0b1b32]/80 p-6 text-slate-100 shadow-[0_32px_80px_-32px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-8">
        <div className="mb-7">
          <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-blue-200">
            ReadIt account
          </span>
          <h1 className="mt-4 text-3xl font-black tracking-tight text-white">Welcome back</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">Log in to continue your journey.</p>
        </div>

        {errorMsg && (
          <div role="alert" className="mb-5 rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm font-medium text-rose-200">
            {errorMsg}
            {unverifiedEmail && (
              <button
                type="button"
                onClick={() => void resendVerification()}
                disabled={loading}
                className="ml-1 font-semibold text-rose-100 underline decoration-rose-300/60 underline-offset-2 transition hover:text-white disabled:opacity-50"
              >
                Resend verification email
              </button>
            )}
          </div>
        )}
        {notice && (
          <p role="status" className="mb-5 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-4 text-sm text-emerald-200">
            {notice}
          </p>
        )}

        <form onSubmit={handleLogin} className="flex flex-col gap-4">
          <div>
            <label htmlFor="login-email" className="mb-2 block text-sm font-semibold text-slate-200">
              Email address
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-slate-500" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="14" rx="2.5" />
                  <path d="m4 7 8 6 8-6" />
                </svg>
              </span>
              <input
                id="login-email"
                type="email"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="email"
                className="w-full rounded-2xl border border-white/10 bg-[#08162b]/90 py-3.5 pl-11 pr-4 text-sm text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                placeholder="you@example.com"
                required
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <label htmlFor="login-password" className="block text-sm font-semibold text-slate-200">
                Password
              </label>
              <Link href="/forgot-password" className="text-xs font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-slate-500" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="10" width="16" height="10" rx="2.5" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                </svg>
              </span>
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-2xl border border-white/10 bg-[#08162b]/90 py-3.5 pl-11 pr-14 text-sm text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                placeholder="Enter your password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-2 my-auto flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white/[0.06] hover:text-blue-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {showPassword ? (
                    <>
                      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
                      <circle cx="12" cy="12" r="3" />
                    </>
                  ) : (
                    <>
                      <path d="m3 3 18 18" />
                      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                      <path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a15.7 15.7 0 0 1-3.1 3.9" />
                      <path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10.6 10.6 0 0 0 5.2-1.4" />
                    </>
                  )}
                </svg>
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full rounded-2xl bg-gradient-to-r from-blue-600 via-blue-500 to-sky-500 px-4 py-3.5 text-sm font-bold text-white shadow-[0_20px_45px_-18px_rgba(59,130,246,0.95)] transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1b32] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Logging in..." : "Log in →"}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
          <span className="h-px flex-1 bg-white/[0.08]" />
          New to ReadIt
          <span className="h-px flex-1 bg-white/[0.08]" />
        </div>

        <p className="text-center text-sm text-slate-400">
          Don&apos;t have an account?{" "}
          <Link href="/signup" className="font-bold text-blue-300 transition hover:text-blue-200 hover:underline">
            Sign up
          </Link>
        </p>
      </section>
    </AuthShell>
  );
}
