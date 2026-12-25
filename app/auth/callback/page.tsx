"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { friendlyAuthError, PRIVACY_VERSION, safeAuthNextPath, TERMS_VERSION } from "../../authConfig";
import { supabase } from "../../supabase";
import { showErrorToast } from "../../lib/toast";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const url = new URL(window.location.href);
    const nextPath = safeAuthNextPath(url.searchParams.get("next"));

    const finishAuthentication = async () => {
      const providerError = url.searchParams.get("error_description") || url.searchParams.get("error");
      if (providerError) throw new Error(providerError.replace(/\+/g, " "));

      const code = url.searchParams.get("code");
      const tokenHash = url.searchParams.get("token_hash");
      const otpType = url.searchParams.get("type");

      if (tokenHash) {
        let verificationError: { message: string } | null = null;
        switch (otpType) {
          case "signup": {
            const result = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "signup" });
            verificationError = result.error;
            break;
          }
          case "email": {
            const result = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
            verificationError = result.error;
            break;
          }
          case "invite": {
            const result = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "invite" });
            verificationError = result.error;
            break;
          }
          case "magiclink": {
            const result = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
            verificationError = result.error;
            break;
          }
          default:
            throw new Error("This verification link is invalid or has expired.");
        }
        if (verificationError) throw verificationError;
      } else if (code) {
        const { data: existingSession, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!existingSession.session) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
        }
      }

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) {
        throw new Error("We could not confirm your sign-in. Please try the link again.");
      }

      const { data: consentComplete, error: consentError } = await supabase.rpc("my_auth_consents_complete", {
        p_terms_version: TERMS_VERSION,
        p_privacy_version: PRIVACY_VERSION,
      });
      if (consentError) throw consentError;
      if (!active) return;
      if (!consentComplete) {
        router.replace(`/auth/consent?next=${encodeURIComponent(nextPath)}`);
        return;
      }
      router.replace(nextPath);
      router.refresh();
    };

    void finishAuthentication().catch((callbackError: unknown) => {
      if (active) {
        const message = friendlyAuthError(
          callbackError instanceof Error ? callbackError.message : "Could not finish authentication.",
        );
        setError(message);
        showErrorToast(message);
      }
    });

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#0b0f17] px-4 py-10 text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 55% 50% at 20% 0%, rgba(37, 99, 235, 0.28), transparent 65%), radial-gradient(ellipse 45% 45% at 90% 95%, rgba(14, 165, 233, 0.14), transparent 68%)",
        }}
      />
      <section className="relative w-full max-w-md rounded-[1.75rem] border border-white/10 bg-[#161d29]/80 p-7 text-center shadow-[0_18px_44px_-32px_rgba(0,0,0,0.8)] backdrop-blur-xl sm:p-9">
        <Link
          href="/"
          className="mx-auto inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <span className="text-2xl font-black tracking-tight text-white">
            Read<span className="text-blue-400">It</span>
          </span>
        </Link>

        {error ? (
          <>
            <div className="mx-auto mt-6 flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-400/20 bg-rose-500/10 text-rose-300">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v5M12 16.5v.01" />
              </svg>
            </div>
            <h1 className="mt-4 text-xl font-bold text-white">Sign-in link could not be used</h1>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              {error}
            </p>
            <a href="/login" className="mt-5 inline-flex items-center gap-2 font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
              Return to login
            </a>
          </>
        ) : (
          <>
            <div className="mx-auto mt-6 flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-400/20 bg-blue-500/10 text-blue-300">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-400" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-xl font-bold text-white">Finishing sign-in</h1>
            <p role="status" className="mt-3 text-sm leading-6 text-slate-400">
              Verifying your account and preparing your ReadIt profile...
            </p>
          </>
        )}
      </section>
    </main>
  );
}
