"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../supabase";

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
    <main className="grid min-h-[80vh] place-items-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">ReadIt account</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Choose a new password</h1>
        {checkingLink ? (
          <p role="status" className="mt-5 text-sm text-slate-600">Checking your secure reset link...</p>
        ) : recoveryReady ? (
          <form onSubmit={updatePassword} className="mt-6 space-y-4">
            <label htmlFor="new-password" className="block text-sm font-medium text-slate-700">New password</label>
            <input id="new-password" type="password" autoComplete="new-password" minLength={6} required
              value={password} onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-3 text-slate-900 outline-none focus:ring-2 focus:ring-blue-500" />
            <label htmlFor="confirm-password" className="block text-sm font-medium text-slate-700">Confirm new password</label>
            <input id="confirm-password" type="password" autoComplete="new-password" minLength={6} required
              value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-3 text-slate-900 outline-none focus:ring-2 focus:ring-blue-500" />
            <button type="submit" disabled={loading} className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50">
              {loading ? "Saving..." : "Update password"}
            </button>
          </form>
        ) : (
          <p className="mt-5 text-sm text-slate-600">Request a fresh reset link to choose a new password.</p>
        )}

        {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {!recoveryReady && !checkingLink && (
          <Link href="/forgot-password" className="mt-5 inline-block text-sm font-semibold text-blue-700 hover:underline">
            Request another reset link
          </Link>
        )}
        {recoveryReady && <Link href="/login" className="mt-5 inline-block text-sm font-semibold text-blue-700 hover:underline">Back to login</Link>}
      </section>
    </main>
  );
}
