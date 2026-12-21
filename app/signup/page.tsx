"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "../supabase";
import { useRouter } from "next/navigation";
import { friendlyAuthError, PRIVACY_VERSION, TERMS_VERSION } from "../authConfig";
import AuthShell from "../components/AuthShell";
import { LEGAL_LINKS } from "../lib/legalLinks";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    const normalizedUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(normalizedUsername)) {
      setErrorMsg("Usernames must be 3–30 characters and use only letters, numbers, or underscores.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    if (!ageConfirmed || !termsAccepted || !privacyAccepted) {
      setErrorMsg("Confirm that you are at least 13 and accept the current Terms & Conditions and Privacy Policy.");
      return;
    }

    setLoading(true);

    try {
      const { data: usernameAvailable, error: availabilityError } = await supabase.rpc(
        "is_username_available",
        { candidate_username: normalizedUsername },
      );
      if (availabilityError) {
        setErrorMsg(availabilityError.message);
        return;
      }
      if (!usernameAvailable) {
        setErrorMsg("That username is already taken. Please choose another one.");
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            username: normalizedUsername,
            age_confirmed: ageConfirmed,
            terms_version: TERMS_VERSION,
            privacy_version: PRIVACY_VERSION,
          },
        },
      });

      if (error) {
        console.error("Supabase signup failed:", error);
        const message = error.message.toLowerCase();
        setErrorMsg(
          message.includes("profiles_username_ci_unique") || message.includes("duplicate key")
            ? "That username is already taken. Please choose another one."
            : friendlyAuthError(error.message),
        );
        return;
      }

      if (data.session) {
        router.replace("/me");
        return;
      }
      setErrorMsg(
        "Supabase is still requiring email verification. Turn off Confirm email in Supabase Auth settings to allow direct signup and sign-in.",
      );
    } catch (signupError) {
      setErrorMsg(signupError instanceof Error ? signupError.message : "Could not create your account. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <section className="rounded-[1.75rem] border border-white/10 bg-[#0b1b32]/80 p-6 text-slate-100 shadow-[0_32px_80px_-32px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-8">
        <div className="mb-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-blue-200">
            Join the community
          </span>
          <h1 className="mt-4 text-3xl font-black tracking-tight text-white">Create your account</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">Join thousands of readers today.</p>
        </div>

        {errorMsg && (
          <div role="alert" className="mb-5 rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm font-medium text-rose-200">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSignup} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="signup-username" className="mb-2 block text-sm font-semibold text-slate-200">
                Username
              </label>
              <input
                id="signup-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                className="w-full rounded-2xl border border-white/10 bg-[#08162b]/90 px-4 py-3 text-sm text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                placeholder="johndoe"
                minLength={3}
                maxLength={30}
                pattern="[A-Za-z0-9_]{3,30}"
                required
              />
            </div>

            <div>
              <label htmlFor="signup-email" className="mb-2 block text-sm font-semibold text-slate-200">
                Email address
              </label>
              <input
                id="signup-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="w-full rounded-2xl border border-white/10 bg-[#08162b]/90 px-4 py-3 text-sm text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                placeholder="you@example.com"
                required
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-slate-500">Use 3–30 letters, numbers, or underscores. Usernames are unique.</p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="signup-password" className="mb-2 block text-sm font-semibold text-slate-200">
                Password
              </label>
              <div className="relative">
                <input
                  id="signup-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded-2xl border border-white/10 bg-[#08162b]/90 px-4 py-3 pr-11 text-sm text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                  placeholder="Min. 6 characters"
                  required
                  minLength={6}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-1.5 my-auto flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.06] hover:text-blue-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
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

            <div>
              <label htmlFor="signup-confirm-password" className="mb-2 block text-sm font-semibold text-slate-200">
                Confirm password
              </label>
              <input
                id="signup-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full rounded-2xl border border-white/10 bg-[#08162b]/90 px-4 py-3 text-sm text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                placeholder="Repeat password"
                required
                minLength={6}
              />
            </div>
          </div>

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
            className="mt-1 w-full rounded-2xl bg-gradient-to-r from-blue-600 via-blue-500 to-sky-500 px-4 py-3.5 text-sm font-bold text-white shadow-[0_20px_45px_-18px_rgba(59,130,246,0.95)] transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1b32] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Creating account..." : "Create account →"}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
          <span className="h-px flex-1 bg-white/[0.08]" />
          Already a reader?
          <span className="h-px flex-1 bg-white/[0.08]" />
        </div>

        <p className="text-center text-sm text-slate-400">
          Already have an account?{" "}
          <Link href="/login" className="font-bold text-blue-300 transition hover:text-blue-200 hover:underline">
            Sign in
          </Link>
        </p>
      </section>
    </AuthShell>
  );
}
