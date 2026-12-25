"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { safeAuthNextPath } from "../authConfig";
import { supabase } from "../supabase";

const AUTH_COOKIE = "readit-auth";
const OPEN_PATHS = new Set([
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/auth/callback",
  "/terms",
  "/privacy",
]);
const ENTRY_PATHS = new Set(["/login", "/signup", "/forgot-password", "/reset-password"]);

function setAuthCookie(authenticated: boolean) {
  document.cookie = `${AUTH_COOKIE}=${authenticated ? "1" : ""}; Path=/; SameSite=Lax; Max-Age=${authenticated ? 60 * 60 * 24 * 7 : 0}`;
}

export default function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;

    const applySession = (hasSession: boolean) => {
      if (!active) return;
      setAuthCookie(hasSession);
      setAuthenticated(hasSession);
      const currentPath = window.location.pathname;

      if (!hasSession) {
        if (!OPEN_PATHS.has(currentPath)) {
          const next = encodeURIComponent(`${window.location.pathname}${window.location.search}${window.location.hash}`);
          router.replace(`/login?next=${next}`);
        }
      } else if (ENTRY_PATHS.has(currentPath)) {
        const next = new URLSearchParams(window.location.search).get("next");
        router.replace(next ? safeAuthNextPath(next) : "/fyp");
      }
      setChecking(false);
    };

    void supabase.auth.getUser().then(({ data, error }) => {
      if (error) void supabase.auth.signOut().catch(() => undefined);
      applySession(Boolean(data.user) && !error);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      applySession(Boolean(session?.user));
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [pathname, router]);

  const isOpen = OPEN_PATHS.has(pathname);
  if (checking || (!authenticated && !isOpen)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#161d29]/80 px-4 py-3 text-sm text-slate-300">
          <span className="h-2 w-2 animate-pulse rounded-full bg-blue-400" />
          Checking your session
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
