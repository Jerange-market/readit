"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { authRedirectUrl } from "../authConfig";
import {
  DEFAULT_APP_PREFERENCES,
  DEFAULT_READER_PREFERENCES,
  READER_FONT_SIZE_CLASSES,
  READER_FONT_SIZE_LABELS,
  loadAppPreferences,
  loadReaderPreferences,
  saveAppPreferences,
  saveReaderPreferences,
  type AppPreferences,
  type ReaderPreferences,
} from "../lib/appPreferences";
import { LEGAL_LINKS } from "../lib/legalLinks";
import { showToast } from "../lib/toast";
import {
  BROWSER_NOTIFICATION_STORAGE_KEY,
  DEFAULT_NOTIFICATION_PREFERENCES,
  loadNotificationPreferences,
  saveNotificationPreferences,
  type NotificationPreferences,
} from "../lib/notifications";
import { supabase } from "../supabase";
import VerifiedBadge from "./VerifiedBadge";

type SettingsProfile = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  is_private: boolean;
  created_at: string | null;
};

type BlockedAccount = {
  id: string;
  blocked_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
};

type SettingsSectionId =
  | "account"
  | "reading"
  | "appearance"
  | "notifications"
  | "privacy"
  | "security"
  | "legal";

type SettingsIconName = SettingsSectionId;

type SettingsSectionMeta = {
  id: SettingsSectionId;
  group: string;
  title: string;
  eyebrow: string;
  summary: string;
  description: string;
  icon: SettingsIconName;
};

const SETTINGS_GROUPS: Array<{ label: string; items: SettingsSectionMeta[] }> = [
  {
    label: "Account",
    items: [
      {
        id: "account",
        group: "Account",
        title: "Account",
        eyebrow: "Your account",
        summary: "Profile, followers, library, and reports",
        description: "Review your ReadIt identity and jump to your profile, library, and reports.",
        icon: "account",
      },
      {
        id: "privacy",
        group: "Account",
        title: "Privacy",
        eyebrow: "Visibility and safety",
        summary: "Private profile and blocked accounts",
        description: "Control who can find your profile and review the accounts you have blocked.",
        icon: "privacy",
      },
      {
        id: "security",
        group: "Account",
        title: "Security",
        eyebrow: "Sign-in and sessions",
        summary: "Password and sign-in session",
        description: "Manage your password and sign out of ReadIt on this device.",
        icon: "security",
      },
    ],
  },
  {
    label: "Reading",
    items: [
      {
        id: "reading",
        group: "Reading",
        title: "Reading",
        eyebrow: "Reader defaults",
        summary: "Page theme, text size, and typeface",
        description: "Set how books open in the ReadIt reader. These preferences are saved on this device and apply whenever you read.",
        icon: "reading",
      },
      {
        id: "appearance",
        group: "Reading",
        title: "Appearance & accessibility",
        eyebrow: "Display",
        summary: "Reduce motion and display comfort",
        description: "Control how motion and animations behave across ReadIt.",
        icon: "appearance",
      },
    ],
  },
  {
    label: "Activity",
    items: [
      {
        id: "notifications",
        group: "Activity",
        title: "Notifications",
        eyebrow: "Activity",
        summary: "Activity alerts and browser notifications",
        description: "Choose which activity notifications you receive. Account, verification, upload, and moderation updates are always delivered.",
        icon: "notifications",
      },
    ],
  },
  {
    label: "Support",
    items: [
      {
        id: "legal",
        group: "Support",
        title: "Legal & support",
        eyebrow: "ReadIt",
        summary: "Policies, safety, and ReadIt information",
        description: "Read the policies that keep ReadIt safe and learn more about the project.",
        icon: "legal",
      },
    ],
  },
];

const SETTINGS_SECTIONS = SETTINGS_GROUPS.flatMap((group) => group.items);
const SETTINGS_SECTION_IDS = new Set<string>(SETTINGS_SECTIONS.map((item) => item.id));

function isSettingsSectionId(value: string): value is SettingsSectionId {
  return SETTINGS_SECTION_IDS.has(value);
}

const LEGAL_ITEMS = [
  {
    href: LEGAL_LINKS.about,
    label: "About Us",
    description: "Learn what ReadIt is and why it exists.",
  },
  {
    href: LEGAL_LINKS.terms,
    label: "Terms & Conditions",
    description: "The rules for using ReadIt and sharing books.",
  },
  {
    href: LEGAL_LINKS.privacy,
    label: "Privacy Policy",
    description: "How ReadIt handles account and usage information.",
  },
  {
    href: LEGAL_LINKS.contentPolicy,
    label: "Content Policy",
    description: "What can be published and how moderation works.",
  },
] as const;

function optionClass(selected: boolean) {
  return `rounded-xl border p-4 text-left transition ${
    selected
      ? "border-blue-400/50 bg-blue-500/10 ring-2 ring-blue-400/20"
      : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
  }`;
}

function switchButtonClass(enabled: boolean) {
  return `inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
    enabled
      ? "border-blue-400/30 bg-blue-500/15 text-blue-200"
      : "border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]"
  }`;
}

function Alert({ tone, children }: { tone: "error" | "success" | "warning"; children: ReactNode }) {
  const classes = tone === "error"
    ? "border-rose-400/20 bg-rose-500/10 text-rose-200"
    : tone === "warning"
      ? "border-amber-400/20 bg-amber-400/10 text-amber-200"
      : "border-emerald-400/20 bg-emerald-500/10 text-emerald-200";
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-xl border p-3 text-sm ${classes}`}>
      {children}
    </p>
  );
}

function LoadingRow({ label }: { label: string }) {
  return (
    <p role="status" className="flex items-center gap-2.5 text-sm text-slate-400">
      <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-blue-400/25 border-t-blue-400" />
      {label}
    </p>
  );
}

function SignedOutPrompt({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-sm leading-6 text-slate-400">{message}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href="/login?next=%2Fsettings"
          className="rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400"
        >
          Log in
        </Link>
        <Link
          href="/signup"
          className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
        >
          Create account
        </Link>
      </div>
    </div>
  );
}

function BackIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 12H5m6-6-6 6 6 6" />
    </svg>
  );
}

function SettingsIcon({ name, className = "h-5 w-5" }: { name: SettingsIconName; className?: string }) {
  const common = {
    viewBox: "0 0 24 24",
    className,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "account":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 20c.8-3.4 3.4-5 7-5s6.2 1.6 7 5" />
        </svg>
      );
    case "reading":
      return (
        <svg {...common}>
          <path d="M12 6.5C10.3 5.2 8.2 4.7 5 5v12.5c3.2-.3 5.3.2 7 1.5 1.7-1.3 3.8-1.8 7-1.5V5c-3.2-.3-5.3.2-7 1.5Z" />
          <path d="M12 6.5V19" />
        </svg>
      );
    case "appearance":
      return (
        <svg {...common}>
          <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
          <circle cx="12" cy="12" r="2.5" />
        </svg>
      );
    case "notifications":
      return (
        <svg {...common}>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
      );
    case "privacy":
      return (
        <svg {...common}>
          <path d="M12 3 5 6v6c0 4.4 2.9 7.4 7 9 4.1-1.6 7-4.6 7-9V6l-7-3Z" />
          <path d="m9.5 12 1.8 1.8 3.5-3.6" />
        </svg>
      );
    case "security":
      return (
        <svg {...common}>
          <rect x="5" y="10" width="14" height="10" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
      );
    case "legal":
      return (
        <svg {...common}>
          <path d="M7 3h7l4 4v14H7V3Z" />
          <path d="M14 3v4h4M10 12h5M10 16h5" />
        </svg>
      );
  }
}

function SettingsCard({ children }: { children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6">
      {children}
    </section>
  );
}

export default function SettingsCenter() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<SettingsProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [accountError, setAccountError] = useState("");

  const [privacySaving, setPrivacySaving] = useState(false);
  const [privacyError, setPrivacyError] = useState("");
  const [blockedAccounts, setBlockedAccounts] = useState<BlockedAccount[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(false);
  const [blockedError, setBlockedError] = useState("");
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [preferencesNeedMigration, setPreferencesNeedMigration] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [preferencesError, setPreferencesError] = useState("");
  const [savingPreference, setSavingPreference] = useState<string | null>(null);

  const [browserSupported, setBrowserSupported] = useState<boolean | null>(null);
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission>("default");
  const [browserEnabled, setBrowserEnabled] = useState(false);
  const [browserError, setBrowserError] = useState("");

  const [readerPreferences, setReaderPreferences] = useState<ReaderPreferences>(DEFAULT_READER_PREFERENCES);
  const [appPreferences, setAppPreferences] = useState<AppPreferences>(DEFAULT_APP_PREFERENCES);
  const [localPreferencesReady, setLocalPreferencesReady] = useState(false);

  const [resetSending, setResetSending] = useState(false);
  const [securityError, setSecurityError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [activeSection, setActiveSection] = useState<SettingsSectionId | null>(null);

  useEffect(() => {
    let active = true;

    const loadProfile = async (userId: string) => {
      if (!active) return;
      setProfileLoading(true);
      let result = await supabase
        .from("profiles")
        .select("user_id, username, display_name, avatar_url, is_verified, is_private, created_at")
        .eq("user_id", userId)
        .maybeSingle();

      if (result.error && (
        result.error.code === "42703"
        || result.error.message.toLowerCase().includes("is_verified")
        || result.error.message.toLowerCase().includes("created_at")
      )) {
        result = await supabase
          .from("profiles")
          .select("user_id, username, display_name, avatar_url, is_private")
          .eq("user_id", userId)
          .maybeSingle();
      }

      if (!active) return;
      setProfileLoading(false);
      if (result.error) {
        setAccountError(result.error.message);
        return;
      }
      if (!result.data) {
        setProfile(null);
        return;
      }
      const row = result.data as Partial<SettingsProfile>;
      setProfile({
        user_id: row.user_id ?? userId,
        username: row.username ?? "",
        display_name: row.display_name ?? null,
        avatar_url: row.avatar_url ?? null,
        is_verified: Boolean(row.is_verified),
        is_private: Boolean(row.is_private),
        created_at: row.created_at ?? null,
      });
    };

    const loadBlockedAccounts = async (userId: string) => {
      if (!active) return;
      setBlockedLoading(true);

      type BlockedRpcRow = {
        block_id: string;
        blocked_id: string;
        username: string | null;
        display_name: string | null;
        avatar_url: string | null;
        is_verified: boolean | null;
      };
      const rpcResult = await supabase.rpc("list_my_blocked_accounts");
      if (!active) return;
      if (!rpcResult.error) {
        const rpcRows = (rpcResult.data ?? []) as BlockedRpcRow[];
        setBlockedAccounts(rpcRows.map((row) => ({
          id: row.block_id,
          blocked_id: row.blocked_id,
          username: row.username,
          display_name: row.display_name,
          avatar_url: row.avatar_url,
          is_verified: Boolean(row.is_verified),
        })));
        setBlockedLoading(false);
        return;
      }

      const rpcErrorMessage = rpcResult.error.message.toLowerCase();
      const rpcMissing = rpcResult.error.code === "PGRST202"
        || rpcResult.error.code === "42883"
        || rpcErrorMessage.includes("list_my_blocked_accounts")
        || rpcErrorMessage.includes("schema cache");
      if (!rpcMissing) {
        setBlockedError(rpcResult.error.message);
        setBlockedLoading(false);
        return;
      }

      const { data: blockRows, error: blockError } = await supabase
        .from("blocks")
        .select("id, blocked_id, created_at")
        .eq("blocker_id", userId)
        .order("created_at", { ascending: false })
        .limit(100);

      if (!active) return;
      if (blockError) {
        setBlockedError(blockError.message);
        setBlockedLoading(false);
        return;
      }

      const rows = (blockRows ?? []) as Array<{ id: string; blocked_id: string; created_at: string }>;
      if (rows.length === 0) {
        setBlockedAccounts([]);
        setBlockedLoading(false);
        return;
      }

      const blockedIds = Array.from(new Set(rows.map((row) => row.blocked_id)));
      type BlockedProfileRow = {
        user_id: string;
        username: string | null;
        display_name: string | null;
        avatar_url: string | null;
        is_verified?: boolean | null;
      };
      const primaryProfilesResult = await supabase
        .from("profiles")
        .select("user_id, username, display_name, avatar_url, is_verified")
        .in("user_id", blockedIds);
      let profilesError = primaryProfilesResult.error;
      let profileRows = (primaryProfilesResult.data ?? []) as BlockedProfileRow[];

      if (profilesError && (
        profilesError.code === "42703"
        || profilesError.message.toLowerCase().includes("is_verified")
      )) {
        const fallbackProfilesResult = await supabase
          .from("profiles")
          .select("user_id, username, display_name, avatar_url")
          .in("user_id", blockedIds);
        profilesError = fallbackProfilesResult.error;
        profileRows = (fallbackProfilesResult.data ?? []) as BlockedProfileRow[];
      }

      if (!active) return;
      if (profilesError) {
        setBlockedError(profilesError.message);
        setBlockedLoading(false);
        return;
      }

      const profilesById = new Map<string, BlockedProfileRow>();
      for (const row of profileRows) {
        profilesById.set(row.user_id, row);
      }
      setBlockedAccounts(rows.map((row) => {
        const blockedProfile = profilesById.get(row.blocked_id);
        return {
          id: row.id,
          blocked_id: row.blocked_id,
          username: blockedProfile?.username ?? null,
          display_name: blockedProfile?.display_name ?? null,
          avatar_url: blockedProfile?.avatar_url ?? null,
          is_verified: Boolean(blockedProfile?.is_verified),
        };
      }));
      setBlockedLoading(false);
    };

    const loadPreferences = async (userId: string) => {
      if (!active) return;
      setNotificationsLoading(true);
      const result = await loadNotificationPreferences(userId);
      if (!active) return;
      setNotificationsLoading(false);
      if (result.error) {
        setPreferencesError(result.error);
        return;
      }
      setPreferences(result.preferences);
      setPreferencesNeedMigration(result.needsMigration);
    };

    const init = async () => {
      setAuthLoading(true);
      setAccountError("");
      try {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (!active) return;
        if (authError) {
          setAccountError(authError.message);
          setAuthLoading(false);
          return;
        }
        const currentUser = authData.user ?? null;
        setUser(currentUser);
        setAuthLoading(false);
        if (!currentUser) return;
        await Promise.all([
          loadProfile(currentUser.id),
          loadBlockedAccounts(currentUser.id),
          loadPreferences(currentUser.id),
        ]);
      } catch (authFailure) {
        if (!active) return;
        setAccountError(authFailure instanceof Error ? authFailure.message : "Could not load your account settings.");
        setAuthLoading(false);
      }
    };

    void init();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setReaderPreferences(loadReaderPreferences());
      setAppPreferences(loadAppPreferences());
      const supported = "Notification" in window;
      setBrowserSupported(supported);
      if (supported) setBrowserPermission(window.Notification.permission);
      const storedEnabled = window.localStorage.getItem(BROWSER_NOTIFICATION_STORAGE_KEY) === "1";
      setBrowserEnabled(storedEnabled && (!supported || window.Notification.permission === "granted"));
      setLocalPreferencesReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!localPreferencesReady) return;
    saveReaderPreferences(readerPreferences);
  }, [localPreferencesReady, readerPreferences]);

  useEffect(() => {
    if (!localPreferencesReady) return;
    saveAppPreferences(appPreferences);
  }, [appPreferences, localPreferencesReady]);

  useEffect(() => {
    const syncSectionFromHash = () => {
      const id = window.location.hash.replace(/^#/, "");
      setActiveSection(isSettingsSectionId(id) ? id : null);
    };
    syncSectionFromHash();
    window.addEventListener("hashchange", syncSectionFromHash);
    window.addEventListener("popstate", syncSectionFromHash);
    return () => {
      window.removeEventListener("hashchange", syncSectionFromHash);
      window.removeEventListener("popstate", syncSectionFromHash);
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [activeSection]);

  const updatePreference = async (key: keyof NotificationPreferences) => {
    if (!user || preferencesNeedMigration || savingPreference) return;
    const previous = preferences;
    const next = { ...preferences, [key]: !preferences[key] };
    setPreferences(next);
    setSavingPreference(key);
    setPreferencesError("");
    const { error: saveError } = await saveNotificationPreferences(user.id, next);
    setSavingPreference(null);
    if (saveError) {
      setPreferences(previous);
      setPreferencesError(saveError);
      return;
    }
    showToast("Notification preferences saved.");
  };

  const toggleBrowserNotifications = async () => {
    if (!browserSupported) return;
    setBrowserError("");
    if (browserEnabled) {
      window.localStorage.setItem(BROWSER_NOTIFICATION_STORAGE_KEY, "0");
      setBrowserEnabled(false);
      showToast("Browser notifications turned off.");
      return;
    }
    let permission = window.Notification.permission;
    if (permission === "default" && typeof window.Notification.requestPermission === "function") {
      permission = await window.Notification.requestPermission();
    }
    setBrowserPermission(permission);
    if (permission !== "granted") {
      setBrowserError("Browser notifications are blocked. Allow notifications for this site in your browser settings.");
      return;
    }
    window.localStorage.setItem(BROWSER_NOTIFICATION_STORAGE_KEY, "1");
    setBrowserEnabled(true);
    showToast("Browser notifications enabled for important updates while ReadIt is open.");
  };

  const togglePrivateProfile = async () => {
    if (!user || !profile || privacySaving) return;
    const nextPrivate = !profile.is_private;
    const previousPrivate = profile.is_private;
    setProfile((current) => current ? { ...current, is_private: nextPrivate } : current);
    setPrivacySaving(true);
    setPrivacyError("");
    const { error: saveError } = await supabase
      .from("profiles")
      .update({ is_private: nextPrivate, updated_at: new Date().toISOString() })
      .eq("user_id", user.id);
    setPrivacySaving(false);
    if (saveError) {
      setProfile((current) => current ? { ...current, is_private: previousPrivate } : current);
      setPrivacyError(saveError.message);
      return;
    }
    window.dispatchEvent(new Event("readit-profile-updated"));
    showToast(nextPrivate ? "Your profile is now private." : "Your profile is now public.");
  };

  const unblockAccount = async (block: BlockedAccount) => {
    if (!user || unblockingId) return;
    setUnblockingId(block.id);
    setBlockedError("");
    const { error: unblockError } = await supabase
      .from("blocks")
      .delete()
      .eq("id", block.id)
      .eq("blocker_id", user.id);
    setUnblockingId(null);
    if (unblockError) {
      setBlockedError(unblockError.message);
      return;
    }
    setBlockedAccounts((current) => current.filter((item) => item.id !== block.id));
    showToast(`Unblocked ${block.display_name?.trim() || (block.username ? `@${block.username}` : "account")}.`);
  };

  const sendPasswordReset = async () => {
    if (!user || resetSending) return;
    if (!user.email) {
      setSecurityError("Your account does not have an email address available.");
      return;
    }
    setResetSending(true);
    setSecurityError("");
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(user.email, {
        redirectTo: authRedirectUrl("/reset-password"),
      });
      if (resetError) {
        setSecurityError(resetError.message);
        return;
      }
      showToast(`Password reset link sent to ${user.email}.`);
    } catch (resetFailure) {
      setSecurityError(resetFailure instanceof Error ? resetFailure.message : "Could not send a password reset link.");
    } finally {
      setResetSending(false);
    }
  };

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSecurityError("");
    const { error: signOutError } = await supabase.auth.signOut();
    setSigningOut(false);
    if (signOutError) {
      setSecurityError(signOutError.message);
      return;
    }
    setUser(null);
    setProfile(null);
    setBlockedAccounts([]);
    router.push("/");
    router.refresh();
  };

  const openSection = (section: SettingsSectionId) => {
    const base = `${window.location.pathname}${window.location.search}`;
    window.history.pushState({ settingsDetail: true }, "", `${base}#${section}`);
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const closeSection = () => {
    if (window.history.state?.settingsDetail) {
      window.history.back();
      return;
    }
    const base = `${window.location.pathname}${window.location.search}`;
    window.history.replaceState(null, "", base);
    setActiveSection(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const goBack = () => {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  const activeItem = activeSection
    ? SETTINGS_SECTIONS.find((item) => item.id === activeSection) ?? null
    : null;

  const metadataUsername = typeof user?.user_metadata?.username === "string" ? user.user_metadata.username : "";
  const profileUsername = profile?.username || metadataUsername;
  const profileName = profile?.display_name?.trim() || profileUsername || user?.email || "Reader";
  const initial = profileName.trim().charAt(0).toUpperCase() || "?";
  const profileHref = profileUsername ? `/u/${encodeURIComponent(profileUsername)}` : "/me";
  const memberSince = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString(undefined, { month: "long", year: "numeric" })
    : null;

  const accountLinks = [
    { href: profileHref, label: "View profile", detail: "See how other readers see you." },
    { href: "/me/edit", label: "Edit profile", detail: "Picture, name, bio, banner, and identity." },
    {
      href: profileUsername ? `/u/${encodeURIComponent(profileUsername)}/followers` : "/me",
      label: "Followers",
      detail: "People who follow your account.",
    },
    {
      href: profileUsername ? `/u/${encodeURIComponent(profileUsername)}/following` : "/me",
      label: "Following",
      detail: "Accounts you follow.",
    },
    { href: "/me", label: "My Library", detail: "Shelves, progress, reviews, and quotes." },
    { href: "/reports", label: "My reports", detail: "Content reports and copyright claims." },
  ];

  const previewTheme = readerPreferences.theme === "warm"
    ? { box: "border-[#c7b38e] bg-[#f2ead8]", muted: "text-[#75634a]", text: "text-[#382f22]" }
    : { box: "border-white/10 bg-[#0d2139]", muted: "text-slate-400", text: "text-slate-200" };

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 text-slate-100 sm:px-8">
      {activeItem ? (
        <>
          <header>
            <button
              type="button"
              onClick={closeSection}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
            >
              <BackIcon className="h-4 w-4" />
              Settings
            </button>
            <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-300">{activeItem.eyebrow}</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">{activeItem.title}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">{activeItem.description}</p>
          </header>

          <div className="mt-6">
            <SettingsCard>
              {activeSection === "account" && (
                <>
            {authLoading ? (
              <LoadingRow label="Loading your account..." />
            ) : !user ? (
              <SignedOutPrompt message="Sign in to manage your profile, notifications, privacy, and security." />
            ) : (
              <div className="space-y-4">
                {accountError && <Alert tone="error">{accountError}</Alert>}
                <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 sm:flex-row sm:items-center">
                  <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 via-sky-500 to-cyan-400 text-2xl font-black text-white ring-2 ring-white/10">
                    <span>{initial}</span>
                    {profile?.avatar_url && (
                      <Image
                        src={profile.avatar_url}
                        alt=""
                        fill
                        unoptimized
                        sizes="64px"
                        className="object-cover"
                        onError={(event) => {
                          event.currentTarget.style.opacity = "0";
                        }}
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-lg font-bold text-white">
                      <span className="truncate">{profileName}</span>
                      {profile?.is_verified && <VerifiedBadge className="h-4 w-4" />}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-slate-400">
                      {profileUsername ? `@${profileUsername}` : "ReadIt reader"}
                      {user.email ? ` · ${user.email}` : ""}
                    </p>
                    {memberSince && <p className="mt-1 text-xs text-slate-500">Member since {memberSince}</p>}
                  </div>
                  <span
                    className={`self-start rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] ${
                      profile?.is_verified
                        ? "border-blue-400/25 bg-blue-500/10 text-blue-200"
                        : "border-white/10 bg-white/[0.04] text-slate-300"
                    }`}
                  >
                    {profileLoading ? "Loading..." : profile?.is_verified ? "Verified reader" : "Active reader"}
                  </span>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {accountLinks.map((item) => (
                    <Link
                      key={item.label}
                      href={item.href}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 transition hover:border-blue-400/25 hover:bg-white/[0.06]"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-white">{item.label}</span>
                        <span className="mt-0.5 block text-xs leading-5 text-slate-400">{item.detail}</span>
                      </span>
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </Link>
                  ))}
                </div>
              </div>
            )}
                </>
              )}

              {activeSection === "reading" && (
                <>
            <div className="space-y-5">
              <div>
                <p className="text-sm font-semibold text-slate-200">Page theme</p>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={readerPreferences.theme === "night"}
                    onClick={() => setReaderPreferences((current) => ({ ...current, theme: "night" }))}
                    className={optionClass(readerPreferences.theme === "night")}
                  >
                    <span className="flex items-center gap-3">
                      <span aria-hidden="true" className="h-10 w-10 shrink-0 rounded-xl border border-white/10 bg-[#0d2139] shadow-inner" />
                      <span>
                        <span className="block text-sm font-semibold text-white">Night</span>
                        <span className="mt-0.5 block text-xs leading-5 text-slate-400">Dark navy pages with soft blue accents.</span>
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={readerPreferences.theme === "warm"}
                    onClick={() => setReaderPreferences((current) => ({ ...current, theme: "warm" }))}
                    className={optionClass(readerPreferences.theme === "warm")}
                  >
                    <span className="flex items-center gap-3">
                      <span aria-hidden="true" className="h-10 w-10 shrink-0 rounded-xl border border-[#c7b38e] bg-[#f2ead8] shadow-inner" />
                      <span>
                        <span className="block text-sm font-semibold text-white">Warm</span>
                        <span className="mt-0.5 block text-xs leading-5 text-slate-400">Cream paper pages with a classic book feel.</span>
                      </span>
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold text-slate-200">Text size</p>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {READER_FONT_SIZE_LABELS.map((label, index) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={readerPreferences.fontSize === index}
                      onClick={() => setReaderPreferences((current) => ({ ...current, fontSize: index }))}
                      className={`${optionClass(readerPreferences.fontSize === index)} text-center`}
                    >
                      <span className="block font-serif text-lg font-bold text-white">Aa</span>
                      <span className="mt-1 block text-[11px] font-semibold text-slate-300">{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold text-slate-200">Typeface</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={readerPreferences.serif}
                    onClick={() => setReaderPreferences((current) => ({ ...current, serif: true }))}
                    className={`${optionClass(readerPreferences.serif)} text-center`}
                  >
                    <span className="block font-serif text-xl font-bold text-white">Aa</span>
                    <span className="mt-1 block text-xs font-semibold text-slate-300">Serif</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={!readerPreferences.serif}
                    onClick={() => setReaderPreferences((current) => ({ ...current, serif: false }))}
                    className={`${optionClass(!readerPreferences.serif)} text-center`}
                  >
                    <span className="block font-sans text-xl font-bold text-white">Aa</span>
                    <span className="mt-1 block text-xs font-semibold text-slate-300">Sans-serif</span>
                  </button>
                </div>
              </div>

              <div className={`rounded-2xl border p-5 ${previewTheme.box}`}>
                <p className={`text-[10px] font-bold uppercase tracking-[0.2em] ${previewTheme.muted}`}>Live preview</p>
                <p
                  className={`mt-3 leading-8 ${READER_FONT_SIZE_CLASSES[readerPreferences.fontSize]} ${
                    readerPreferences.serif ? "font-serif" : "font-sans"
                  } ${previewTheme.text}`}
                >
                  Every page should feel comfortable to read. Adjust the theme, size, and typeface until it feels right.
                </p>
              </div>
            </div>
                </>
              )}

              {activeSection === "appearance" && (
                <>
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div>
                <p className="text-sm font-semibold text-white">Reduce motion</p>
                <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400">
                  Minimize page-turn, banner, drawer, and hover animations throughout the app.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={appPreferences.reduceMotion}
                onClick={() => setAppPreferences((current) => ({ ...current, reduceMotion: !current.reduceMotion }))}
                className={switchButtonClass(appPreferences.reduceMotion)}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    appPreferences.reduceMotion
                      ? "bg-blue-300 shadow-[0_0_10px_rgba(147,197,253,0.9)]"
                      : "bg-slate-500"
                  }`}
                />
                {appPreferences.reduceMotion ? "On" : "Off"}
              </button>
            </div>
                </>
              )}

              {activeSection === "notifications" && (
                <>
            {authLoading ? (
              <LoadingRow label="Loading notification settings..." />
            ) : !user ? (
              <SignedOutPrompt message="Sign in to choose which activity notifications you receive and enable browser alerts." />
            ) : (
              <div className="space-y-4">
                {notificationsLoading && <LoadingRow label="Loading notification preferences..." />}
                {preferencesNeedMigration && (
                  <Alert tone="warning">
                    Notification preferences need the database update in <span className="font-semibold">202612210001_notification_experience.sql</span>. Apply it in the Supabase SQL Editor to save these toggles.
                  </Alert>
                )}
                {preferencesError && <Alert tone="error">{preferencesError}</Alert>}

                <div className="grid gap-3 sm:grid-cols-3">
                  {([
                    ["likes_enabled", "Likes", "When someone likes one of your books."],
                    ["follows_enabled", "Follows", "When someone starts following you."],
                    ["reviews_enabled", "Reviews", "When someone leaves feedback on your book."],
                  ] as const).map(([key, label, description]) => {
                    const enabled = preferences[key];
                    const disabled = notificationsLoading || preferencesNeedMigration || savingPreference !== null;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        disabled={disabled}
                        onClick={() => void updatePreference(key)}
                        className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.035] p-4 text-left transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <span>
                          <span className="block text-sm font-semibold text-white">{label}</span>
                          <span className="mt-1 block text-xs leading-5 text-slate-400">{description}</span>
                        </span>
                        <span className={`mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${enabled ? "bg-blue-500" : "bg-slate-700"}`}>
                          <span className={`h-5 w-5 rounded-full bg-white shadow transition ${enabled ? "translate-x-5" : "translate-x-0"}`} />
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div>
                    <p className="text-sm font-semibold text-white">Browser notifications</p>
                    <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400">
                      Show a browser alert for important updates while ReadIt is open. Likes, follows, and reviews stay in the bell only.
                    </p>
                    {browserSupported && browserPermission === "denied" && (
                      <p className="mt-2 text-xs text-amber-300">Browser notifications are blocked in your browser settings.</p>
                    )}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={browserEnabled}
                    disabled={!browserSupported}
                    onClick={() => void toggleBrowserNotifications()}
                    className={switchButtonClass(browserEnabled)}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${
                        browserEnabled
                          ? "bg-blue-300 shadow-[0_0_10px_rgba(147,197,253,0.9)]"
                          : "bg-slate-500"
                      }`}
                    />
                    {browserSupported === null ? "Checking..." : browserSupported ? (browserEnabled ? "On" : "Off") : "Unsupported"}
                  </button>
                </div>

                {browserError && <Alert tone="error">{browserError}</Alert>}

                <Link
                  href="/notifications"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline"
                >
                  Open notification center
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                </Link>
              </div>
            )}
                </>
              )}

              {activeSection === "privacy" && (
                <>
            {authLoading ? (
              <LoadingRow label="Loading privacy settings..." />
            ) : !user ? (
              <SignedOutPrompt message="Sign in to manage profile visibility and blocked accounts." />
            ) : (
              <div className="space-y-5">
                {privacyError && <Alert tone="error">{privacyError}</Alert>}

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div>
                    <p className="text-sm font-semibold text-white">Private profile</p>
                    <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400">
                      When private, your profile is hidden from search and other readers. You can still follow accounts, read books, and use your library.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={profile?.is_private ?? false}
                    disabled={!profile || profileLoading || privacySaving}
                    onClick={() => void togglePrivateProfile()}
                    className={switchButtonClass(profile?.is_private ?? false)}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${
                        profile?.is_private
                          ? "bg-blue-300 shadow-[0_0_10px_rgba(147,197,253,0.9)]"
                          : "bg-slate-500"
                      }`}
                    />
                    {privacySaving ? "Saving..." : profile?.is_private ? "On" : "Off"}
                  </button>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white">Blocked accounts</p>
                      <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400">
                        Blocked accounts are hidden from each other and cannot follow one another. You can unblock them here at any time.
                      </p>
                    </div>
                    {blockedAccounts.length > 0 && (
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
                        {blockedAccounts.length}
                      </span>
                    )}
                  </div>

                  {blockedError && <p role="alert" className="mt-3 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{blockedError}</p>}

                  {blockedLoading ? (
                    <p role="status" className="mt-3 flex items-center gap-2 text-sm text-slate-400">
                      <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-blue-400/25 border-t-blue-400" />
                      Loading blocked accounts...
                    </p>
                  ) : blockedAccounts.length === 0 ? (
                    <p className="mt-3 text-sm text-slate-500">You have not blocked any accounts.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-white/[0.06]">
                      {blockedAccounts.map((block) => {
                        const name = block.display_name?.trim() || (block.username ? `@${block.username}` : "Unavailable account");
                        return (
                          <li key={block.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 text-sm font-bold text-white ring-1 ring-white/10">
                                <span>{name.charAt(0).toUpperCase() || "?"}</span>
                                {block.avatar_url && (
                                  <Image
                                    src={block.avatar_url}
                                    alt=""
                                    fill
                                    unoptimized
                                    sizes="36px"
                                    className="object-cover"
                                    onError={(event) => {
                                      event.currentTarget.style.display = "none";
                                    }}
                                  />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-white">
                                  <span className="truncate">{name}</span>
                                  {block.is_verified && <VerifiedBadge className="h-4 w-4" />}
                                </p>
                                {block.username && <p className="truncate text-xs text-slate-400">@{block.username}</p>}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void unblockAccount(block)}
                              disabled={unblockingId !== null}
                              className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {unblockingId === block.id ? "Unblocking..." : "Unblock"}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}
                </>
              )}

              {activeSection === "security" && (
                <>
            {authLoading ? (
              <LoadingRow label="Loading security settings..." />
            ) : !user ? (
              <SignedOutPrompt message="Sign in to manage your password and account session." />
            ) : (
              <div className="space-y-4">
                {securityError && <Alert tone="error">{securityError}</Alert>}

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div>
                    <p className="text-sm font-semibold text-white">Password</p>
                    <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400">
                      Send a secure password reset link to {user.email ?? "your account email"}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void sendPasswordReset()}
                    disabled={resetSending}
                    className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {resetSending ? "Sending link..." : "Send reset link"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-400/15 bg-rose-500/[0.05] p-4">
                  <div>
                    <p className="text-sm font-semibold text-white">Sign out</p>
                    <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400">
                      Log out of ReadIt on this device. Your library and reading progress stay in your account.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    disabled={signingOut}
                    className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {signingOut ? "Signing out..." : "Log out"}
                  </button>
                </div>
              </div>
            )}
                </>
              )}

              {activeSection === "legal" && (
                <>
            <div className="grid gap-2 sm:grid-cols-2">
              {LEGAL_ITEMS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-blue-400/25 hover:bg-white/[0.06]"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-white">{item.label}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-slate-400">{item.description}</span>
                  </span>
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 5h5v5M19 5l-8 8M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5" />
                  </svg>
                </a>
              ))}
            </div>
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-xs leading-5 text-slate-400">
              <p className="font-semibold text-slate-300">ReadIt for web</p>
              <p className="mt-1">
                Account, notification, privacy, and security settings sync with your ReadIt account. Reading and accessibility preferences are saved on this device.
              </p>
            </div>
                </>
              )}
            </SettingsCard>
          </div>
        </>
      ) : (
        <>
          <header>
            <button
              type="button"
              onClick={goBack}
              aria-label="Go back"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
            >
              <BackIcon className="h-5 w-5" />
            </button>
            <p className="mt-7 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-300">ReadIt preferences</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">Settings</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
              Manage your account, reading experience, notifications, privacy, and security in one place.
            </p>
          </header>

          <div className="mt-8 space-y-7">
            {SETTINGS_GROUPS.map((group) => {
              const groupId = `settings-group-${group.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
              return (
                <section key={group.label} aria-labelledby={groupId}>
                  <h2 id={groupId} className="mb-2.5 px-1 text-sm font-semibold text-slate-400">
                    {group.label}
                  </h2>
                  <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b1b32]/75 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur">
                    <div className="divide-y divide-white/[0.06]">
                      {group.items.map((item) => (
                        <a
                          key={item.id}
                          href={`#${item.id}`}
                          onClick={(event) => {
                            event.preventDefault();
                            openSection(item.id);
                          }}
                          className="group flex items-center gap-4 px-4 py-4 text-left transition hover:bg-white/[0.04] focus-visible:bg-white/[0.05] focus-visible:outline-none sm:px-5"
                        >
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition group-hover:border-blue-400/25 group-hover:bg-blue-500/10 group-hover:text-blue-200">
                            <SettingsIcon name={item.icon} className="h-5 w-5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold text-white">{item.title}</span>
                            <span className="mt-0.5 block text-xs leading-5 text-slate-400">{item.summary}</span>
                          </span>
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            className="h-5 w-5 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-slate-300"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="m9 6 6 6-6 6" />
                          </svg>
                        </a>
                      ))}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}
