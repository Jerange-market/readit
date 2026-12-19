"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../supabase";
import AuthShell from "../components/AuthShell";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [checkingLink, setCheckingLink] = useState(true);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    const tokenHash = url.searchParams.get("token_hash");
    const isRecoveryLink = Boolean(code || tokenHash || url.searchParams.get("type") === "recovery"
      || window.location.hash.includes("type=recovery"));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session && active) {
        setRecoveryReady(true);
        setCheckingLink(false);
      }
    });

    const validateRecovery = async () => {
      if (!isRecoveryLink) {
        if (active) {
          setError("This reset link is invalid or has expired. Request a new one.");
          setCheckingLink(false);
        }
        return;
      }

      try {
        if (tokenHash && url.searchParams.get("type") === "recovery") {
          const { error: verifyError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: "recovery",
          });
          if (verifyError) throw verifyError;
        } else if (code) {
          const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
          if (sessionError) throw sessionError;
          if (!sessionData.session) {
            const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
            if (exchangeError) throw exchangeError;
          }
        }

        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!data.session) throw new Error("This reset link is invalid or has expired. Request a new one.");
        if (active) {
          setRecoveryReady(true);
          setCheckingLink(false);
        }
      } catch (validationError) {
        if (active) {
          setError(validationError instanceof Error ? validationError.message : "Could not verify this reset link.");
          setCheckingLink(false);
        }
      }
    };

    void validateRecovery();
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const updatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      router.replace("/me");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update your password.");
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
        <h1 className="mt-4 text-3xl font-black tracking-tight text-white">Choose a new password</h1>

        {checkingLink ? (
          <p role="status" className="mt-5 flex items-center gap-3 text-sm text-slate-400">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-400" aria-hidden="true" />
            Checking your secure reset link...
          </p>
        ) : recoveryReady ? (
          <form onSubmit={updatePassword} className="mt-6 space-y-4">
            <div>
              <label htmlFor="new-password" className="mb-2 block text-sm font-semibold text-slate-200">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                minLength={6}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-2xl border border-white/10 bg-[#08162b]/90 px-4 py-3.5 text-sm text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
              />
            </div>
            <div>
              <label htmlFor="confirm-password" className="mb-2 block text-sm font-semibold text-slate-200">
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={6}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Repeat your new password"
                className="w-full rounded-2xl border border-white/10 bg-[#08162b]/90 px-4 py-3.5 text-sm text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-gradient-to-r from-blue-600 via-blue-500 to-sky-500 px-4 py-3.5 text-sm font-bold text-white shadow-[0_20px_45px_-18px_rgba(59,130,246,0.95)] transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Saving..." : "Update password"}
            </button>
          </form>
        ) : (
          <p className="mt-5 text-sm leading-6 text-slate-400">Request a fresh reset link to choose a new password.</p>
        )}

        {error && (
          <p role="alert" className="mt-5 rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">
            {error}
          </p>
        )}
        {!recoveryReady && !checkingLink && (
          <Link href="/forgot-password" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
            Request another reset link
          </Link>
        )}
        {recoveryReady && (
          <Link href="/login" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
            Back to login
          </Link>
        )}
      </section>
    </AuthShell>
  );
}
