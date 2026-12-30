"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../authConfig";
import { showErrorToast } from "../../lib/toast";
import { supabase } from "../../supabase";

export type HeaderProfile = {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  role: string | null;
};

export type ReaditNavigationState = {
  pathname: string;
  user: User | null;
  profile: HeaderProfile | null;
  profileName: string;
  profileUsername: string | null;
  profileHref: string;
  initial: string;
  accountReady: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  moderationCounts: { pendingUploads: number; openReports: number };
  menuOpen: boolean;
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  toggleMenu: () => void;
  closeMenu: () => void;
  signOut: () => Promise<void>;
  isActive: (href: string) => boolean;
};

export function useReaditNavigation(): ReaditNavigationState {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<HeaderProfile | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [moderationCounts, setModerationCounts] = useState({ pendingUploads: 0, openReports: 0 });
  const currentUserId = useRef<string | null>(null);
  const currentPathname = useRef(pathname);
  const profileUsername = profile?.username || (user?.user_metadata?.username as string | undefined) || null;
  const accountReady = Boolean(user && profile && profileUsername);
  const isModerator = profile?.role === "admin" || profile?.role === "moderator" || isAdmin;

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
        showErrorToast("This account is suspended, banned, or otherwise unavailable. Contact ReadIt support for help.");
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
        showErrorToast(consentError.message, "Could not verify account acceptance.");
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
      const { data: isModeratorAccess, error: roleError } = await supabase.rpc("is_readit_moderator");
      if (!active || currentUserId.current !== userId) return;
      if (roleError) {
        console.error("Could not check navigation moderator access:", roleError.message);
        return;
      }
      if (isModeratorAccess) {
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
        supabase.from("uploads").select("id", { count: "exact", head: true }).in("status", ["pending", "quarantined"]),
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

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      showErrorToast(error.message, "Could not log out.");
      return;
    }
    setMenuOpen(false);
  };

  const isActive = (href: string) => {
    if (href.includes("#")) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return {
    pathname,
    user,
    profile,
    profileName,
    profileUsername,
    profileHref,
    initial,
    accountReady,
    isAdmin,
    isModerator,
    moderationCounts,
    menuOpen,
    setMenuOpen,
    toggleMenu: () => setMenuOpen((open) => !open),
    closeMenu: () => setMenuOpen(false),
    signOut,
    isActive,
  };
}
