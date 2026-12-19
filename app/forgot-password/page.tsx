"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { supabase } from "../supabase";
import { authRedirectUrl } from "../authConfig";
import AuthShell from "../components/AuthShell";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const requestReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setSent(false);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: authRedirectUrl("/reset-password"),
      });
      if (resetError) {
        setError(resetError.message);
        return;
      }
      setSent(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not request a reset link.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <section className="rounded-[1.75rem] border border-white/10 bg-[#0b1b32]/80 p-6 text-slate-100 shadow-[0_32px_80px_-32px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-8">
        <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-blue-200">
          ReadIt account
        </span>
        <h1 className="mt-4 text-3xl font-black tracking-tight text-white">Reset your password</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Enter your account email and we’ll send a secure password reset link.
        </p>

        {error && (
          <p role="alert" className="mt-5 rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">
            {error}
          </p>
        )}
        {sent && (
          <p role="status" className="mt-5 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-4 text-sm text-emerald-200">
            If an account exists for that email, a password reset link has been sent.
          </p>
        )}

        <form onSubmit={requestReset} className="mt-6 space-y-4">
          <div>
            <label htmlFor="reset-email" className="mb-2 block text-sm font-semibold text-slate-200">
              Email address
            </label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-2xl border border-white/10 bg-[#08162b]/90 px-4 py-3.5 text-sm text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-gradient-to-r from-blue-600 via-blue-500 to-sky-500 px-4 py-3.5 text-sm font-bold text-white shadow-[0_20px_45px_-18px_rgba(59,130,246,0.95)] transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Sending link..." : "Send reset link"}
          </button>
        </form>

        <Link href="/login" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5m6-6-6 6 6 6" />
          </svg>
          Back to login
        </Link>
      </section>
    </AuthShell>
  );
}
