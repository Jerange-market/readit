"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { PRIVACY_VERSION, safeAuthNextPath, TERMS_VERSION } from "../../authConfig";
import { supabase } from "../../supabase";
import AuthShell from "../../components/AuthShell";
import { LEGAL_LINKS } from "../../lib/legalLinks";
import { showErrorToast } from "../../lib/toast";

export default function AuthConsentPage() {
  const router = useRouter();
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;
      if (sessionError) {
        showErrorToast(sessionError.message, "Could not check your sign-in.");
      } else if (!data.session) {
        showErrorToast("Sign in again before confirming these account terms.");
      } else {
        setSessionReady(true);
      }
      setCheckingSession(false);
    };

    void checkSession();
    return () => {
      active = false;
    };
  }, []);

  const saveConsent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ageConfirmed || !termsAccepted || !privacyAccepted) {
      showErrorToast("Confirm that you are at least 13 and accept the current Terms & Conditions and Privacy Policy.");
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
        showErrorToast(consentError.message, "Could not save your consent.");
        return;
      }
      const nextPath = safeAuthNextPath(new URLSearchParams(window.location.search).get("next"));
      router.replace(nextPath);
    } catch (consentError) {
      showErrorToast(
        consentError instanceof Error ? consentError.message : "",
        "Could not save your consent.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <section className="rounded-[1.75rem] border border-white/10 bg-[#0b1b32]/80 p-6 text-slate-100 shadow-[0_32px_80px_-32px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-8">
        <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-blue-200">
          One last step
        </span>
        <h1 className="mt-4 text-3xl font-black tracking-tight text-white">Confirm your account details</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Before continuing, confirm your age and review the current ReadIt Terms &amp; Conditions and Privacy Policy.
        </p>

        {checkingSession ? (
          <p role="status" className="mt-6 flex items-center gap-3 text-sm text-slate-400">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-400" aria-hidden="true" />
            Checking your sign-in...
          </p>
        ) : sessionReady ? (
          <form onSubmit={saveConsent} className="mt-6 space-y-4">
            <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-sm text-slate-300">
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={ageConfirmed}
                  onChange={(event) => setAgeConfirmed(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] text-blue-500 focus:ring-blue-500/40"
                />
                <span>I confirm that I am at least 13 years old.</span>
              </label>
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(event) => setTermsAccepted(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] text-blue-500 focus:ring-blue-500/40"
                />
                <span>
                  I accept the{" "}
                  <Link href={LEGAL_LINKS.terms} className="font-semibold text-blue-300 underline decoration-blue-300/40 underline-offset-2 transition hover:text-blue-200">
                    Terms &amp; Conditions
                  </Link>
                  .
                </span>
              </label>
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={privacyAccepted}
                  onChange={(event) => setPrivacyAccepted(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] text-blue-500 focus:ring-blue-500/40"
                />
                <span>
                  I have read and accept the{" "}
                  <Link href={LEGAL_LINKS.privacy} className="font-semibold text-blue-300 underline decoration-blue-300/40 underline-offset-2 transition hover:text-blue-200">
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-gradient-to-r from-blue-600 via-blue-500 to-sky-500 px-4 py-3.5 text-sm font-bold text-white shadow-[0_20px_45px_-18px_rgba(59,130,246,0.95)] transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Saving..." : "Continue"}
            </button>
          </form>
        ) : (
          <Link href="/login" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
            Go to login
          </Link>
        )}
      </section>
    </AuthShell>
  );
}
