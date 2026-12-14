"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { PRIVACY_VERSION, TERMS_VERSION } from "../authConfig";
import NotificationBell from "./NotificationBell";
import { supabase } from "../supabase";

type HeaderProfile = {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  role: string | null;
};

export default function Navigation() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<HeaderProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuError, setMenuError] = useState("");
  const [accountNotice, setAccountNotice] = useState("");
  const currentUserId = useRef<string | null>(null);
  const currentPathname = useRef(pathname);

  useEffect(() => {
    currentPathname.current = pathname;
  }, [pathname]);

  useEffect(() => {
    let active = true;

    const loadProfile = async (userId: string) => {
      const { data: isActive, error: statusError } = await supabase.rpc("is_active_readit_user");
      if (!active || currentUserId.current !== userId) return;
      if (statusError) {
        console.error("Could not check account status:", statusError.message);
        return;
      }
      if (!isActive) {
        setAccountNotice("This account is suspended or unavailable. Contact ReadIt support for help.");
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) console.error("Could not sign out unavailable account:", signOutError.message);
        router.replace("/");
        return;
      }

      const { data: consentsComplete, error: consentError } = await supabase.rpc("my_auth_consents_complete", {
        p_terms_version: TERMS_VERSION,
        p_privacy_version: PRIVACY_VERSION,
      });
      if (!active || currentUserId.current !== userId) return;
      if (consentError) {
        setAccountNotice(`Could not verify account acceptance: ${consentError.message}`);
        return;
      }
      if (!consentsComplete && currentPathname.current !== "/auth/consent" && currentPathname.current !== "/auth/callback") {
        const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        router.replace(`/auth/consent?next=${encodeURIComponent(currentPath)}`);
        return;
      }

      const { data, error } = await supabase
        .from("profiles")
        .select("username, display_name, avatar_url")
        .eq("user_id", userId)
        .maybeSingle();

      if (!active || currentUserId.current !== userId) return;
      if (error) {
        console.error("Could not load navigation profile:", error.message);
        return;
      }
      setProfile(data ? {
        username: data.username,
        display_name: data.display_name ?? null,
        avatar_url: data.avatar_url ?? null,
        role: null,
      } : null);
      const { data: isModerator, error: roleError } = await supabase.rpc("is_readit_moderator");
      if (!active || currentUserId.current !== userId) return;
      if (roleError) {
        console.error("Could not check navigation moderator access:", roleError.message);
        return;
      }
      if (isModerator) {
        setProfile((current) => current ? { ...current, role: "moderator" } : current);
      }
    };

    const applySession = (sessionUser: User | null) => {
      currentUserId.current = sessionUser?.id ?? null;
      setUser(sessionUser);
      setProfile(null);
      setAuthReady(true);
      if (sessionUser) {
        setAccountNotice("");
        window.setTimeout(() => void loadProfile(sessionUser.id), 0);
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      applySession(session?.user ?? null);
    });

    const refreshProfile = () => {
      if (currentUserId.current) void loadProfile(currentUserId.current);
    };
    window.addEventListener("readit-profile-updated", refreshProfile);

    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener("readit-profile-updated", refreshProfile);
    };
  }, [router]);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  const profileName = profile?.display_name || user?.user_metadata?.display_name || user?.email || "Reader";
  const initial = profileName.trim().charAt(0).toUpperCase() || "?";
  const profileUsername = profile?.username || user?.user_metadata?.username;
  const accountReady = Boolean(user && profile && profileUsername);

  if (pathname.startsWith("/works/") && pathname.endsWith("/read")) return null;

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      setMenuError(error.message);
      return;
    }
    setMenuOpen(false);
  };

  const closeMenu = () => setMenuOpen(false);

  return (
    <>
      <nav className="sticky top-0 z-50 flex items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:px-6">
        <button
          type="button"
          aria-label="Open navigation menu"
          aria-expanded={menuOpen}
          aria-controls="readit-navigation-menu"
          title="Open menu"
          onClick={() => {
            setMenuError("");
            setMenuOpen((open) => !open);
          }}
          className="flex shrink-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
        >
          <Image src="/readit-logo-v2.png" alt="ReadIt" width={60} height={60} priority className="h-10 w-10 object-contain sm:h-11 sm:w-11" />
        </button>

        <div className="flex items-center gap-1.5 font-medium text-slate-600 sm:gap-2">
          <Link
            href="/search"
            aria-label="Search"
            title="Search"
            className="mr-1 inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-orange-50 hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 4.2 4.2" />
            </svg>
          </Link>
          {accountReady && <NotificationBell userId={user!.id} />}
          <Link href="/entertainment" className="hidden rounded-lg px-2 py-2 text-xs transition hover:bg-slate-50 hover:text-orange-700 sm:inline-flex sm:px-3 sm:text-sm">Entertainment</Link>
          <Link href="/education" className="hidden rounded-lg px-2 py-2 text-xs transition hover:bg-slate-50 hover:text-orange-700 sm:inline-flex sm:px-3 sm:text-sm">Education</Link>
          <Link href="/novels" className="hidden rounded-lg px-2 py-2 text-xs transition hover:bg-slate-50 hover:text-orange-700 sm:inline-flex sm:px-3 sm:text-sm">Novels</Link>
          {(profile?.role === "admin" || profile?.role === "moderator") && (
            <Link href="/admin/uploads" className="hidden rounded-lg px-2 py-2 text-xs transition hover:bg-slate-50 hover:text-orange-700 md:inline-flex md:px-3 md:text-sm">Moderation</Link>
          )}
          {(profile?.role === "admin" || profile?.role === "moderator") && (
            <Link href="/admin/reports" className="hidden rounded-lg px-2 py-2 text-xs transition hover:bg-slate-50 hover:text-orange-700 md:inline-flex md:px-3 md:text-sm">Reports</Link>
          )}
          {accountReady && (
            <Link
              href="/dashboard"
              aria-label="Author dashboard"
              title="Author dashboard"
              className="inline-flex h-9 items-center justify-center rounded-lg px-2 text-slate-600 transition hover:bg-orange-50 hover:text-orange-700 sm:px-3"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="8" height="8" rx="1.5" />
                <rect x="13" y="3" width="8" height="5" rx="1.5" />
                <rect x="13" y="10" width="8" height="11" rx="1.5" />
                <rect x="3" y="13" width="8" height="8" rx="1.5" />
              </svg>
              <span className="sr-only sm:not-sr-only sm:ml-2 sm:text-sm">Dashboard</span>
            </Link>
          )}

          <div className="mx-1 h-6 w-px bg-slate-200 sm:mx-2" />

          {!authReady ? (
            <div className="h-9 w-20" aria-hidden="true" />
          ) : accountReady ? (
            <Link
              href={profileUsername ? `/u/${encodeURIComponent(profileUsername)}` : "/me"}
              aria-label="Your profile"
              title="Your profile"
              className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-orange-50 font-bold text-orange-800 ring-1 ring-orange-100 transition hover:ring-orange-300"
            >
              <span>{initial}</span>
              {profile?.avatar_url && (
                <img
                  key={profile.avatar_url}
                  src={profile.avatar_url}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 h-full w-full object-cover"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              )}
            </Link>
          ) : (
            <>
              <Link href="/login" className="rounded-lg px-2 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-orange-700 sm:px-3 sm:text-sm">
                Log in
              </Link>
              <Link href="/signup" className="rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-orange-700 sm:px-4 sm:text-sm">
                Sign up
              </Link>
            </>
          )}
        </div>
      </nav>

      {accountNotice && (
        <p role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
          {accountNotice}
        </p>
      )}

      {menuOpen && (
        <div className="fixed inset-0 z-[60]">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={closeMenu}
            className="absolute inset-0 h-full w-full bg-slate-950/30"
          />
          <aside
            id="readit-navigation-menu"
            role="dialog"
            aria-modal="true"
            aria-label="ReadIt navigation"
            className="absolute inset-y-0 left-0 flex w-[min(19rem,88vw)] flex-col overflow-y-auto border-r border-slate-200 bg-white px-5 py-6 shadow-2xl"
          >
            <div className="mb-8 flex items-center justify-between">
              <Link href="/me" onClick={closeMenu} className="flex items-center gap-2">
                <Image src="/readit-logo-v2.png" alt="" width={52} height={52} className="h-10 w-10 object-contain" />
                <span className="font-bold tracking-tight text-slate-900">ReadIt</span>
              </Link>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={closeMenu}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Reading activity</p>
            <nav aria-label="Reading activity" className="space-y-1">
              <Link href="/" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Home</Link>
              <Link href="/search" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Browse books</Link>
              {accountReady && (
                <>
                  <Link href="/me" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-orange-50 hover:text-orange-700">My Library</Link>
                  <Link href="/dashboard" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Author dashboard</Link>
                  <Link href="/upload" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Upload a book</Link>
                  <Link href="/me#new-shelf" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Create shelf</Link>
                  <Link href="/me#activity" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Activity</Link>
                  <Link href="/me#quotes" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Saved quotes</Link>
                </>
              )}
            </nav>

            <p className="mb-3 mt-8 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Account</p>
            <nav aria-label="Account" className="space-y-1">
              {accountReady && (
                <>
                  <Link href={`/u/${encodeURIComponent(profileUsername!)}`} onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Your profile</Link>
                  <Link href="/me/edit" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Profile settings</Link>
                  {(profile?.role === "admin" || profile?.role === "moderator") && <Link href="/admin/uploads" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Moderation</Link>}
                  {(profile?.role === "admin" || profile?.role === "moderator") && <Link href="/admin/reports" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Reports and copyright claims</Link>}
                  <Link href="/reports" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">My reports</Link>
                </>
              )}
              {user
                ? <button type="button" onClick={() => void signOut()} className="block w-full rounded-xl px-3 py-2.5 text-left text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Log out</button>
                : <><Link href="/login" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Log in</Link><Link href="/signup" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">Sign up</Link></>}
            </nav>
            {menuError && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{menuError}</p>}

            {accountReady && (
              <div className="mt-auto flex items-center gap-3 border-t border-slate-100 pt-5">
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-100 font-bold text-orange-800">
                  <span>{initial}</span>
                  {profile?.avatar_url && (
                    <Image src={profile.avatar_url} alt="" aria-hidden="true" fill unoptimized sizes="40px" className="object-cover" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{profileName}</p>
                  {profileUsername && <p className="truncate text-xs text-slate-500">@{profileUsername}</p>}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
