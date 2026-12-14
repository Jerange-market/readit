"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "../supabase";
import { useRouter } from "next/navigation";
import { authRedirectUrl, friendlyAuthError } from "../authConfig";

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [unverifiedEmail, setUnverifiedEmail] = useState(false);
  const [notice, setNotice] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setNotice("");
    setUnverifiedEmail(false);
    setLoading(true);

    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: identifier.trim(),
        password,
      });

      if (authError) {
        const unverified = authError.message.toLowerCase().includes("email not confirmed");
        setUnverifiedEmail(unverified);
        setErrorMsg(unverified ? "Verify your email address before logging in." : friendlyAuthError(authError.message));
      } else {
        router.push("/");
        router.refresh();
      }
    } catch (loginError) {
      setErrorMsg(loginError instanceof Error ? loginError.message : "Could not log in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const resendVerification = async () => {
    if (!identifier.trim()) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: identifier.trim(),
        options: { emailRedirectTo: authRedirectUrl("/auth/callback?next=/me") },
      });
      if (error) {
        setErrorMsg(friendlyAuthError(error.message));
        return;
      }
      setNotice("If the account needs verification, a new link has been sent.");
      setUnverifiedEmail(false);
    } catch (resendError) {
      setErrorMsg(resendError instanceof Error ? resendError.message : "Could not resend the verification email.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen">
      {/* LEFT SIDE - FORM */}
      <div className="w-full md:w-1/2 flex items-center justify-center p-8 bg-white">
        <div className="w-full max-w-md">
          <div className="mb-8">
            {/* Darkened the heading text */}
            <h1 className="text-3xl font-bold mb-2 text-gray-900">Welcome back</h1>
            <p className="text-gray-600">Log in to continue your journey.</p>
          </div>

          {errorMsg && (
            <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-4 text-sm font-medium">
              {errorMsg}
              {unverifiedEmail && (
                <button type="button" onClick={() => void resendVerification()} disabled={loading}
                  className="ml-1 font-semibold underline disabled:opacity-50">
                  Resend verification email
                </button>
              )}
            </div>
          )}
          {notice && <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}

          <form onSubmit={handleLogin} className="flex flex-col gap-4">
            <div>
              <input
                type="email" 
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="email"
                /* Added text-gray-900 and placeholder-gray-400 */
                className="w-full border p-3 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500" 
                placeholder="Email"
                required 
              />
            </div>

            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-lg border p-3 pr-14 text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Password"
                required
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
            <div className="text-right">
              <Link href="/forgot-password" className="text-sm font-semibold text-blue-600 hover:underline">
                Forgot password?
              </Link>
            </div>

            <button 
              type="submit" 
              disabled={loading}
              className="w-full bg-blue-600 text-white py-3 rounded-lg font-bold hover:bg-blue-700 transition disabled:opacity-50 mt-2"
            >
              {loading ? "Logging in..." : "Log in →"}
            </button>
          </form>

          <p className="text-center text-gray-600 mt-8">
            Don&apos;t have an account? <Link href="/signup" className="text-blue-600 font-bold hover:underline">Sign up</Link>
          </p>
        </div>
      </div>

      {/* RIGHT SIDE - IMAGE */}
      <div className="hidden md:flex w-1/2 bg-blue-50 relative items-center justify-center overflow-hidden">
        <div className="absolute inset-0 bg-blue-600 opacity-10"></div>
        <img 
          src="https://images.unsplash.com/photo-1481627834876-b7833e8f5570?q=80&w=2000&auto=format&fit=crop" 
          alt="Books" 
          className="object-cover w-full h-full opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent flex flex-col justify-end p-12 text-white">
          <h2 className="text-4xl font-bold mb-4">Pick up where you left off.</h2>
          <p className="text-lg text-gray-200">Your personal library is waiting for you.</p>
        </div>
      </div>
    </main>
  );
}