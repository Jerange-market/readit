"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { supabase } from "../supabase";
import { authRedirectUrl } from "../authConfig";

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
    <main className="grid min-h-[80vh] place-items-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">ReadIt account</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Reset your password</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Enter your account email and we’ll send a secure password reset link.</p>

        {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {sent && (
          <p role="status" className="mt-5 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            If an account exists for that email, a password reset link has been sent.
          </p>
        )}

        <form onSubmit={requestReset} className="mt-6 space-y-4">
          <label htmlFor="reset-email" className="block text-sm font-medium text-slate-700">Email address</label>
          <input
            id="reset-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-3 text-slate-900 outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button type="submit" disabled={loading} className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50">
            {loading ? "Sending link..." : "Send reset link"}
          </button>
        </form>

        <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-blue-700 hover:underline">
          Back to login
        </Link>
      </section>
    </main>
  );
}
