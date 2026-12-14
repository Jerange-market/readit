"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { PRIVACY_VERSION, safeAuthNextPath, TERMS_VERSION } from "../../authConfig";
import { supabase } from "../../supabase";

export default function AuthConsentPage() {
  const router = useRouter();
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      else if (!data.session) setError("Sign in again before confirming these account terms.");
      setCheckingSession(false);
    };

    void checkSession();
    return () => {
      active = false;
    };
  }, []);

  const saveConsent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!ageConfirmed || !termsAccepted || !privacyAccepted) {
      setError("Confirm that you are at least 13 and accept the current Terms of Use and Privacy Notice.");
      return;
    }

    setLoading(true);
    try {
      const { error: consentError } = await supabase.rpc("record_my_auth_consents", {
        p_terms_version: TERMS_VERSION,
        p_privacy_version: PRIVACY_VERSION,
        p_age_confirmed: ageConfirmed,
      });
      if (consentError) {
        setError(consentError.message);
        return;
      }
      const nextPath = safeAuthNextPath(new URLSearchParams(window.location.search).get("next"));
      router.replace(nextPath);
    } catch (consentError) {
      setError(consentError instanceof Error ? consentError.message : "Could not save your consent.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="grid min-h-[80vh] place-items-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">One last step</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Confirm your account details</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Before continuing, confirm your age and review the current ReadIt terms and privacy notice.</p>

        {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        {checkingSession ? (
          <p role="status" className="mt-6 text-sm text-slate-600">Checking your sign-in...</p>
        ) : !error ? (
          <form onSubmit={saveConsent} className="mt-6 space-y-4">
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input type="checkbox" checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)}
                className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
              <span>I confirm that I am at least 13 years old.</span>
            </label>
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input type="checkbox" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)}
                className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
              <span>I accept the <Link href="/terms" className="font-semibold text-blue-700 underline">Terms of Use</Link>.</span>
            </label>
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input type="checkbox" checked={privacyAccepted} onChange={(event) => setPrivacyAccepted(event.target.checked)}
                className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
              <span>I have read and accept the <Link href="/privacy" className="font-semibold text-blue-700 underline">Privacy Notice</Link>.</span>
            </label>
            <button type="submit" disabled={loading} className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50">
              {loading ? "Saving..." : "Continue"}
            </button>
          </form>
        ) : (
          <Link href="/login" className="mt-5 inline-block text-sm font-semibold text-blue-700 hover:underline">Go to login</Link>
        )}
      </section>
    </main>
  );
}
