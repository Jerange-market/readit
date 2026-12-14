"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "../supabase";
import { useRouter } from "next/navigation";
import { authRedirectUrl, friendlyAuthError, PRIVACY_VERSION, TERMS_VERSION } from "../authConfig";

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
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [confirmationSent, setConfirmationSent] = useState(false);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setConfirmationSent(false);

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
      setErrorMsg("Confirm that you are at least 13 and accept the current Terms of Use and Privacy Notice.");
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
          emailRedirectTo: authRedirectUrl("/auth/callback?next=/me"),
          data: {
            username: normalizedUsername,
            age_confirmed: ageConfirmed,
            terms_version: TERMS_VERSION,
            privacy_version: PRIVACY_VERSION,
          },
        },
      });

      if (error) {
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
      setConfirmationSent(true);
    } catch (signupError) {
      setErrorMsg(signupError instanceof Error ? signupError.message : "Could not create your account. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const resendConfirmation = async () => {
    if (!email.trim()) {
      setErrorMsg("Enter your email address first.");
      return;
    }
    setResending(true);
    setErrorMsg("");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: { emailRedirectTo: authRedirectUrl("/auth/callback?next=/me") },
      });
      if (error) {
        setErrorMsg(friendlyAuthError(error.message));
        return;
      }
      setConfirmationSent(true);
    } catch (resendError) {
      setErrorMsg(resendError instanceof Error ? resendError.message : "Could not resend the verification email.");
    } finally {
      setResending(false);
    }
  };

  return (
    <main className="flex min-h-screen">
      {/* LEFT SIDE - FORM */}
      <div className="w-full md:w-1/2 flex items-center justify-center p-8 bg-white">
        <div className="w-full max-w-md">
          <div className="mb-8">
            {/* Darkened the heading text */}
            <h1 className="text-3xl font-bold mb-2 text-gray-900">Create your account</h1>
            <p className="text-gray-600">Join thousands of readers today.</p>
          </div>

          {errorMsg && (
            <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-4 text-sm font-medium">
              {errorMsg}
            </div>
          )}
          {confirmationSent && (
            <div role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
              Check your inbox for a verification link. You must verify your email before using your account.
              <button type="button" onClick={() => void resendConfirmation()} disabled={resending}
                className="ml-1 font-semibold underline disabled:opacity-50">
                {resending ? "Sending..." : "Resend email"}
              </button>
            </div>
          )}

          <form onSubmit={handleSignup} className="flex flex-col gap-4">
            <div>
              <input 
                type="text" 
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                /* Added text-gray-900 and placeholder-gray-400 */
                className="w-full border p-3 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500" 
                placeholder="Username (e.g. johndoe)"
                minLength={3}
                maxLength={30}
                pattern="[A-Za-z0-9_]{3,30}"
                required 
              />
              <p className="mt-1 text-xs text-gray-500">Use 3–30 letters, numbers, or underscores. Usernames are unique.</p>
            </div>

            <div>
              <input 
                type="email" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="w-full border p-3 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500" 
                placeholder="you@example.com"
                required 
              />
            </div>
            
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full rounded-lg border p-3 pr-14 text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Password"
                required 
                minLength={6}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex items-center rounded-r-lg px-4 text-gray-600 hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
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

            <div>
              <input 
                type="password" 
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full border p-3 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500" 
                placeholder="Confirm password"
                required 
                minLength={6}
              />
            </div>

            <div className="space-y-3 text-sm text-gray-700">
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)}
                  className="mt-1 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                <span>I confirm that I am at least 13 years old.</span>
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)}
                  className="mt-1 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                <span>I accept the <Link href="/terms" className="text-blue-600 hover:underline">Terms of Use</Link>.</span>
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={privacyAccepted} onChange={(event) => setPrivacyAccepted(event.target.checked)}
                  className="mt-1 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                <span>I have read and accept the <Link href="/privacy" className="text-blue-600 hover:underline">Privacy Notice</Link>.</span>
              </label>
            </div>

            <button 
              type="submit" 
              disabled={loading}
              className="w-full bg-blue-600 text-white py-3 rounded-lg font-bold hover:bg-blue-700 transition disabled:opacity-50 mt-2"
            >
              {loading ? "Creating account..." : "Create account →"}
            </button>
          </form>

          <p className="text-center text-gray-600 mt-8">
            Already have an account? <Link href="/login" className="text-blue-600 font-bold hover:underline">Sign in</Link>
          </p>
        </div>
      </div>

      {/* RIGHT SIDE - IMAGE */}
      <div className="hidden md:flex w-1/2 bg-blue-50 relative items-center justify-center overflow-hidden">
        <div className="absolute inset-0 bg-blue-600 opacity-10"></div>
        <img 
          src="https://images.unsplash.com/photo-1507842217343-583bb7270b66?q=80&w=2000&auto=format&fit=crop" 
          alt="Library" 
          className="object-cover w-full h-full opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent flex flex-col justify-end p-12 text-white">
          <h2 className="text-4xl font-bold mb-4">A brighter reading experience awaits.</h2>
          <p className="text-lg text-gray-200">Read the books behind the movies, study, and discover.</p>
        </div>
      </div>
    </main>
  );
}