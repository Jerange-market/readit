"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { friendlyAuthError, PRIVACY_VERSION, safeAuthNextPath, TERMS_VERSION } from "../../authConfig";
import { supabase } from "../../supabase";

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
        const message = callbackError instanceof Error ? callbackError.message : "Could not finish authentication.";
        setError(friendlyAuthError(message));
      }
    });

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main className="grid min-h-[70vh] place-items-center bg-slate-50 px-4">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm">
        {error ? (
          <>
            <h1 className="text-xl font-bold text-slate-900">Sign-in link could not be used</h1>
            <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>
            <a href="/login" className="mt-5 inline-block font-semibold text-blue-700 hover:underline">Return to login</a>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-slate-900">Finishing sign-in</h1>
            <p role="status" className="mt-3 text-sm text-slate-600">Verifying your account and preparing your ReadIt profile...</p>
          </>
        )}
      </section>
    </main>
  );
}
