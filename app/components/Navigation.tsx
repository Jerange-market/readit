"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { PRIVACY_VERSION, TERMS_VERSION } from "../authConfig";
import { LEGAL_LINKS } from "../lib/legalLinks";
import NotificationBell from "./NotificationBell";
import VerifiedBadge from "./VerifiedBadge";
import { supabase } from "../supabase";

type HeaderProfile = {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  role: string | null;
};

const AUTH_ROUTES = new Set(["/login", "/signup", "/forgot-password", "/reset-password"]);

export default function Navigation() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<HeaderProfile | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuError, setMenuError] = useState("");
  const [accountNotice, setAccountNotice] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [moderationCounts, setModerationCounts] = useState({ pendingUploads: 0, openReports: 0 });
  const currentUserId = useRef<string | null>(null);
  const currentPathname = useRef(pathname);
  const profileUsername = profile?.username || user?.user_metadata?.username;
  const accountReady = Boolean(user && profile && profileUsername);
  const isModerator = profile?.role === "admin" || profile?.role === "moderator";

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
        setAccountNotice("This account is suspended, banned, or otherwise unavailable. Contact ReadIt support for help.");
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

      type NavigationProfileRow = {
        username: string;
        display_name: string | null;
        avatar_url: string | null;
        is_verified?: boolean | null;
      };
      let navigationProfile: NavigationProfileRow | null = null;
      let navigationProfileError: string | null = null;
      const profileWithVerification = await supabase
        .from("profiles")
        .select("username, display_name, avatar_url, is_verified")
        .eq("user_id", userId)
        .maybeSingle();

      if (!profileWithVerification.error) {
        navigationProfile = profileWithVerification.data as NavigationProfileRow | null;
      } else if (profileWithVerification.error.message.toLowerCase().includes("is_verified")) {
        const fallbackProfile = await supabase
          .from("profiles")
          .select("username, display_name, avatar_url")
          .eq("user_id", userId)
          .maybeSingle();
        navigationProfile = fallbackProfile.data as NavigationProfileRow | null;
        navigationProfileError = fallbackProfile.error?.message ?? null;
      } else {
        navigationProfileError = profileWithVerification.error.message;
      }

      if (!active || currentUserId.current !== userId) return;
      if (navigationProfileError) {
        console.error("Could not load navigation profile:", navigationProfileError);
        return;
      }
      setProfile(navigationProfile ? {
        username: navigationProfile.username,
        display_name: navigationProfile.display_name ?? null,
        avatar_url: navigationProfile.avatar_url ?? null,
        is_verified: Boolean(navigationProfile.is_verified),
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
      const { data: isAdminAccess, error: adminError } = await supabase.rpc("is_readit_admin");
      if (!active || currentUserId.current !== userId) return;
      if (adminError) {
        console.error("Could not check navigation administrator access:", adminError.message);
      } else {
        setIsAdmin(Boolean(isAdminAccess));
      }
    };

    const applySession = (sessionUser: User | null) => {
      currentUserId.current = sessionUser?.id ?? null;
      setUser(sessionUser);
      setProfile(null);
      setIsAdmin(false);
      setModerationCounts({ pendingUploads: 0, openReports: 0 });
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

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!accountReady || !isModerator || !user?.id) return;

    let active = true;
    const loadModerationCounts = async () => {
      const [uploadsResult, reportsResult] = await Promise.all([
        supabase.from("uploads").select("id", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("content_reports").select("id", { count: "exact", head: true }).in("status", ["submitted", "in_review"]),
      ]);
      if (!active) return;
      if (uploadsResult.error || reportsResult.error) {
        console.error(
          "Could not load moderation queue counts:",
          uploadsResult.error?.message ?? reportsResult.error?.message,
        );
        return;
      }
      setModerationCounts({
        pendingUploads: uploadsResult.count ?? 0,
        openReports: reportsResult.count ?? 0,
      });
    };

    void loadModerationCounts();
    const refresh = () => void loadModerationCounts();
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("readit-moderation-updated", refresh);
    const channel = supabase
      .channel(`readit-moderation-counts-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "uploads" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "content_reports" }, refresh)
      .subscribe();

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("readit-moderation-updated", refresh);
      void supabase.removeChannel(channel);
    };
  }, [accountReady, isModerator, user?.id]);

  const profileName = profile?.display_name || user?.user_metadata?.display_name || user?.email || "Reader";
  const initial = profileName.trim().charAt(0).toUpperCase() || "?";
  const profileHref = profileUsername ? `/u/${encodeURIComponent(profileUsername)}` : "/me";

  if (AUTH_ROUTES.has(pathname) || pathname.startsWith("/auth/")) return null;

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      setMenuError(error.message);
      return;
    }
    setMenuOpen(false);
  };

  const closeMenu = () => setMenuOpen(false);

  const isActive = (href: string) => {
    if (href.includes("#")) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const drawerLinkClass = (href: string, accent = false) => {
    const active = isActive(href);
    return `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
      active
        ? "bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-[0_10px_30px_-12px_rgba(59,130,246,0.85)]"
        : accent
          ? "text-blue-200 hover:bg-blue-500/10 hover:text-white"
          : "text-slate-300 hover:bg-white/[0.055] hover:text-white"
    }`;
  };

  return (
    <>
      <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#071222]/85 shadow-[0_18px_40px_-28px_rgba(2,8,23,0.9)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1680px] items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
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
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.035] text-slate-300 transition hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <Link href="/" aria-label="ReadIt home" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
              <span className="text-xl font-black tracking-tight text-white sm:text-2xl">
                Read<span className="text-blue-400">It</span>
              </span>
            </Link>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {accountReady && (
              <>
                <NotificationBell key={user!.id} userId={user!.id} />
                <Link
                  href={profileHref}
                  aria-label={`Open ${profileName}'s profile`}
                  title="Your profile"
                  className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-gradient-to-br from-blue-500 to-cyan-400 text-sm font-bold text-white shadow-[0_8px_24px_-12px_rgba(59,130,246,0.9)] transition hover:ring-2 hover:ring-blue-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  {profile?.avatar_url ? (
                    <Image
                      src={profile.avatar_url}
                      alt=""
                      fill
                      unoptimized
                      sizes="40px"
                      className="object-cover"
                    />
                  ) : initial}
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>

      {accountNotice && (
        <p role="status" className="border-b border-amber-400/20 bg-amber-400/10 px-4 py-2 text-center text-sm text-amber-200">
          {accountNotice}
        </p>
      )}

      {menuOpen && (
        <div className="fixed inset-0 z-[60]">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={closeMenu}
            className="absolute inset-0 h-full w-full bg-slate-950/70 backdrop-blur-sm"
          />
          <aside
            id="readit-navigation-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="absolute inset-y-0 left-0 flex w-[min(19.5rem,88vw)] flex-col overflow-y-auto border-r border-white/10 bg-[#071222] px-4 py-5 shadow-2xl [animation:readit-drawer-in_220ms_ease-out]"
          >
            <div className="mb-7 flex items-center justify-between gap-3">
              <Link href="/" onClick={closeMenu} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                <span className="text-2xl font-black tracking-tight text-white">
                  Read<span className="text-blue-400">It</span>
                </span>
              </Link>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={closeMenu}
                className="rounded-xl border border-white/10 bg-white/[0.035] p-2 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Read and discover</p>
            <nav aria-label="Read and discover" className="space-y-1">
              <Link href="/fyp" onClick={closeMenu} aria-current={pathname === "/fyp" ? "page" : undefined} className={drawerLinkClass("/fyp")}>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3.5 13.7 8l4.5 1.7-4.5 1.7L12 16l-1.7-4.6L5.8 9.7 10.3 8 12 3.5Z" />
                  <path d="m18.5 15.5.8 2.5 2.5.8-2.5.8-.8 2.4-.8-2.4-2.5-.8 2.5-.8.8-2.5Z" />
                </svg>
                For You
              </Link>
              <Link href="/search" onClick={closeMenu} aria-current={pathname === "/search" ? "page" : undefined} className={drawerLinkClass("/search")}>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m16 16 4.5 4.5" />
                </svg>
                Browse books
              </Link>
              {accountReady && (
                <>
                  <Link href="/me" onClick={closeMenu} aria-current={pathname === "/me" ? "page" : undefined} className={drawerLinkClass("/me")}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
                      <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
                    </svg>
                    My Library
                  </Link>
                  <Link href="/dashboard" onClick={closeMenu} className={drawerLinkClass("/dashboard")}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="8" height="8" rx="1.5" />
                      <rect x="13" y="3" width="8" height="5" rx="1.5" />
                      <rect x="13" y="10" width="8" height="11" rx="1.5" />
                      <rect x="3" y="13" width="8" height="8" rx="1.5" />
                    </svg>
                    Author dashboard
                  </Link>
                  <Link href="/upload" onClick={closeMenu} className={drawerLinkClass("/upload", true)}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 16V5m0 0L8 9m4-4 4 4M5 19h14" />
                    </svg>
                    Upload a book
                  </Link>
                </>
              )}
            </nav>

            <p className="mb-2 mt-7 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Account</p>
            <nav aria-label="Account" className="space-y-1">
              {accountReady && (
                <>
                  <Link href={profileHref} onClick={closeMenu} className={drawerLinkClass(profileHref)}>
                    Your profile
                  </Link>
                  {profileUsername && (
                    <>
                      <Link
                        href={`/u/${encodeURIComponent(profileUsername)}/followers`}
                        onClick={closeMenu}
                        className={drawerLinkClass(`/u/${encodeURIComponent(profileUsername)}/followers`)}
                      >
                        Followers
                      </Link>
                      <Link
                        href={`/u/${encodeURIComponent(profileUsername)}/following`}
                        onClick={closeMenu}
                        className={drawerLinkClass(`/u/${encodeURIComponent(profileUsername)}/following`)}
                      >
                        Following
                      </Link>
                    </>
                  )}
                  <Link href="/me/edit" onClick={closeMenu} className={drawerLinkClass("/me/edit")}>
                    Profile settings
                  </Link>
                  <Link href="/reports" onClick={closeMenu} className={drawerLinkClass("/reports")}>
                    My reports
                  </Link>
                  <Link href="/notifications" onClick={closeMenu} className={drawerLinkClass("/notifications")}>
                    Notifications
                  </Link>
                </>
              )}
              {user ? (
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-rose-300 transition hover:bg-rose-500/10 hover:text-rose-200"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" />
                  </svg>
                  Log out
                </button>
              ) : (
                <>
                  <Link href="/login" onClick={closeMenu} className={drawerLinkClass("/login", true)}>
                    Log in
                  </Link>
                  <Link
                    href="/signup"
                    onClick={closeMenu}
                    className="mt-2 flex items-center justify-center rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-3 py-2.5 text-sm font-semibold text-white shadow-[0_12px_30px_-14px_rgba(59,130,246,0.85)] transition hover:from-blue-500 hover:to-blue-400"
                  >
                    Sign up
                  </Link>
                  <Link href="/forgot-password" onClick={closeMenu} className="block rounded-xl px-3 py-2.5 text-sm font-medium text-slate-400 transition hover:bg-white/[0.055] hover:text-slate-100">
                    Forgot password
                  </Link>
                </>
              )}
            </nav>

            {accountReady && isModerator && (
              <>
                <p className="mb-2 mt-7 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Moderation</p>
                <nav aria-label="Moderation" className="space-y-1">
                  {isAdmin && (
                    <Link href="/admin/users" onClick={closeMenu} className={drawerLinkClass("/admin/users")}>
                      Manage accounts
                    </Link>
                  )}
                  <Link href="/admin/uploads" onClick={closeMenu} className={drawerLinkClass("/admin/uploads")}>
                    <span>Upload moderation</span>
                    {moderationCounts.pendingUploads > 0 && (
                      <span className="ml-auto rounded-full border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                        {moderationCounts.pendingUploads > 99 ? "99+" : moderationCounts.pendingUploads}
                      </span>
                    )}
                  </Link>
                  <Link href="/admin/reports" onClick={closeMenu} className={drawerLinkClass("/admin/reports")}>
                    <span>Reports and copyright claims</span>
                    {moderationCounts.openReports > 0 && (
                      <span className="ml-auto rounded-full border border-orange-400/20 bg-orange-400/10 px-2 py-0.5 text-[11px] font-bold text-orange-200">
                        {moderationCounts.openReports > 99 ? "99+" : moderationCounts.openReports}
                      </span>
                    )}
                  </Link>
                </nav>
              </>
            )}

            <p className="mb-2 mt-7 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Support and legal</p>
            <nav aria-label="Support and legal" className="space-y-1">
              <Link href={LEGAL_LINKS.about} onClick={closeMenu} className={drawerLinkClass(LEGAL_LINKS.about)}>
                About Us
              </Link>
              <Link href={LEGAL_LINKS.terms} onClick={closeMenu} className={drawerLinkClass(LEGAL_LINKS.terms)}>
                Terms &amp; Conditions
              </Link>
              <Link href={LEGAL_LINKS.privacy} onClick={closeMenu} className={drawerLinkClass(LEGAL_LINKS.privacy)}>
                Privacy Policy
              </Link>
              <Link href={LEGAL_LINKS.contentPolicy} onClick={closeMenu} className={drawerLinkClass(LEGAL_LINKS.contentPolicy)}>
                Content Policy
              </Link>
            </nav>

            {menuError && <p role="alert" className="mt-3 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{menuError}</p>}

            {accountReady && (
              <div className="mt-auto flex items-center gap-3 border-t border-white/[0.08] pt-5">
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 via-sky-500 to-cyan-400 font-bold text-white ring-1 ring-white/15">
                  <span>{initial}</span>
                  {profile?.avatar_url && (
                    <Image src={profile.avatar_url} alt="" aria-hidden="true" fill unoptimized sizes="40px" className="object-cover" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-white">
                    <span className="truncate">{profileName}</span>
                    {profile?.is_verified && <VerifiedBadge className="h-4 w-4" />}
                  </p>
                  {profileUsername && <p className="truncate text-xs text-slate-400">@{profileUsername}</p>}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
