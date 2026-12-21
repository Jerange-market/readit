"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import VerifiedBadge from "./VerifiedBadge";
import { showToast } from "../lib/toast";

type Profile = {
  user_id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  background_image_url?: string | null;
  is_private: boolean;
  is_verified?: boolean;
};

type ProfileWork = {
  id: string;
  title: string;
  author_display: string | null;
  cover_url: string | null;
};

type ProgressWork = {
  work_id: string;
  page_id: string;
  percent_complete: number;
  works: { id: string; title: string; cover_url: string | null } | null;
};

type ProfileViewProps = {
  username?: string;
  ownProfile?: boolean;
};

type ProfileTab = "shelves" | "books";

function isMissingOptionalProfileColumn(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const message = error.message?.toLowerCase() ?? "";
  return (
    error.code === "42703"
    || error.code === "42501"
    || message.includes("background_image_url")
    || message.includes("is_verified")
  );
}

function socialActionErrorMessage(action: "follow" | "unfollow" | "block" | "unblock", message: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes("row-level security") || normalized.includes("permission denied")) {
    if (action === "follow") {
      return "Could not follow this account. Make sure both accounts are active and try again.";
    }
    if (action === "unfollow") {
      return "Could not unfollow this account right now. Please try again.";
    }
    if (action === "block") {
      return "Could not block this account. Make sure your account is active and try again.";
    }
    return "Could not unblock this account right now. Please try again.";
  }
  if (action === "follow" && (normalized.includes("duplicate key") || normalized.includes("unique constraint"))) {
    return "You are already following this account.";
  }
  return message;
}

function BookShelf({
  title,
  books,
  action,
}: {
  title: string;
  books: Array<{
    id: string;
    title: string;
    author_display?: string | null;
    cover_url: string | null;
    percent_complete?: number;
  }>;
  action?: { href: string; label: string };
}) {
  return (
    <section className="mt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-lg font-black tracking-tight text-white sm:text-xl">
          <span aria-hidden="true" className="h-5 w-1 rounded-full bg-gradient-to-b from-blue-300 to-cyan-400" />
          {title}
        </h2>
        {action && (
          <Link
            href={action.href}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-4 py-2 text-sm font-semibold text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400"
          >
            <span aria-hidden="true" className="text-lg leading-none">+</span>
            {action.label}
          </Link>
        )}
      </div>
      {books.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.025] px-5 py-10 text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.035] text-slate-400">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
              <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
            </svg>
          </span>
          <p className="mt-3 text-sm text-slate-400">Nothing here yet.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {books.map((book) => (
            <li key={book.id}>
              <Link
                href={`/works/${book.id}`}
                className="group block rounded-2xl border border-white/10 bg-[#0b1b32]/65 p-3 shadow-[0_24px_60px_-38px_rgba(2,8,23,0.95)] backdrop-blur transition hover:-translate-y-1 hover:border-blue-400/30 hover:bg-[#0d2140]/80"
              >
                <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 shadow-[0_18px_36px_-18px_rgba(0,0,0,0.8)] ring-1 ring-white/10">
                  {book.cover_url && (
                    <Image
                      src={book.cover_url}
                      alt=""
                      fill
                      unoptimized
                      sizes="(max-width: 640px) 50vw, 230px"
                      className="z-10 object-cover"
                      onError={(event) => {
                        event.currentTarget.style.opacity = "0";
                      }}
                    />
                  )}
                  <span className="absolute inset-0 z-0 flex items-center justify-center p-3 text-center font-serif text-sm font-bold leading-snug text-white/90">
                    {book.title}
                  </span>
                  {typeof book.percent_complete === "number" && (
                    <span className="absolute inset-x-0 bottom-0 z-20 h-1.5 bg-black/30">
                      <span
                        className="block h-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                        style={{ width: `${Math.min(100, Math.max(0, book.percent_complete))}%` }}
                      />
                    </span>
                  )}
                </div>
                <h3 className="mt-3 line-clamp-2 text-sm font-semibold leading-snug text-white transition group-hover:text-blue-200">
                  {book.title}
                </h3>
                {book.author_display && (
                  <p className="mt-1 truncate text-xs text-slate-400">{book.author_display}</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ProfileAvatar({ src, name }: { src: string | null; name: string }) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  return (
    <div
      role="img"
      aria-label={`Profile picture for ${name}`}
      className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 via-sky-500 to-cyan-400 text-3xl font-black text-white shadow-[0_24px_50px_-20px_rgba(37,99,235,0.9)] ring-4 ring-[#0b1b32] sm:h-28 sm:w-28"
    >
      <span>{initial}</span>
      {src && (
        <Image
          src={src}
          alt=""
          fill
          unoptimized
          sizes="(max-width: 640px) 80px, 112px"
          className="object-cover"
          onError={(event) => {
            event.currentTarget.style.opacity = "0";
          }}
        />
      )}
    </div>
  );
}

export default function ProfileView({ username, ownProfile = false }: ProfileViewProps) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [accountActive, setAccountActive] = useState(false);
  const [works, setWorks] = useState<ProfileWork[]>([]);
  const [progress, setProgress] = useState<ProgressWork[]>([]);
  const [counts, setCounts] = useState({ followers: 0, following: 0, works: 0 });
  const [isFollowing, setIsFollowing] = useState(false);
  const [followUpdating, setFollowUpdating] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>("shelves");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showVerifiedBanner, setShowVerifiedBanner] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const followRequestInFlight = useRef(false);

  useEffect(() => {
    const handleProfileUpdated = () => setReloadToken((value) => value + 1);
    window.addEventListener("readit-profile-updated", handleProfileUpdated);
    return () => window.removeEventListener("readit-profile-updated", handleProfileUpdated);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!profile || !viewerId || viewerId !== profile.user_id) {
        setShowVerifiedBanner(false);
        return;
      }
      const storageKey = `readit-verified-banner:${profile.user_id}`;
      if (!profile.is_verified) {
        window.localStorage.removeItem(storageKey);
        setShowVerifiedBanner(false);
        return;
      }
      setShowVerifiedBanner(window.localStorage.getItem(storageKey) !== "1");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [profile, viewerId]);

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      setLoading(true);
      setError("");
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) {
        if (active) {
          setError(authError.message);
          setLoading(false);
        }
        return;
      }

      if (!active) return;
      const currentUserId = authData.user?.id ?? null;
      setViewerId(currentUserId);
      if (currentUserId) {
        const { data: isActive, error: activeError } = await supabase.rpc("is_active_readit_user");
        if (!active) return;
        if (activeError) {
          console.error("Could not check account status:", activeError.message);
          setAccountActive(true);
        } else {
          setAccountActive(Boolean(isActive));
        }
      } else {
        setAccountActive(false);
      }

      const baseColumns = "user_id, username, display_name, bio, avatar_url, is_private";
      type ProfileQueryResult = { data: unknown; error: { message: string; code?: string } | null };
      const loadProfileRow = async (
        column: "user_id" | "username",
        value: string,
      ): Promise<ProfileQueryResult> => {
        const columnSets = [
          `${baseColumns}, background_image_url, is_verified`,
          `${baseColumns}, is_verified`,
          `${baseColumns}, background_image_url`,
          baseColumns,
        ];
        let result: ProfileQueryResult = { data: null, error: null };
        for (const columns of columnSets) {
          result = await supabase
            .from("profiles")
            .select(columns)
            .eq(column, value)
            .maybeSingle();
          if (!result.error || !isMissingOptionalProfileColumn(result.error)) return result;
        }
        return result;
      };

      let profileResult: ProfileQueryResult;
      if (ownProfile) {
        profileResult = currentUserId
          ? await loadProfileRow("user_id", currentUserId)
          : { data: null, error: null };
      } else {
        profileResult = await loadProfileRow("username", username ?? "");
      }

      const { data: profileData, error: profileError } = profileResult;

      if (!active) return;
      if (profileError) {
        setError(profileError.message);
        setLoading(false);
        return;
      }
      if (!profileData) {
        setError(ownProfile ? "Sign in to view your profile." : "This profile is unavailable.");
        setLoading(false);
        return;
      }

      const loadedProfile = profileData as Profile;
      setProfile(loadedProfile);

      const [followersResult, followingResult, worksResult] = await Promise.all([
        supabase.from("follows").select("id", { count: "exact", head: true })
          .eq("following_id", loadedProfile.user_id),
        supabase.from("follows").select("id", { count: "exact", head: true })
          .eq("follower_id", loadedProfile.user_id),
        supabase.from("works").select("id", { count: "exact", head: true })
          .eq("uploaded_by", loadedProfile.user_id)
          .eq("status", "published").eq("visibility", "published"),
      ]);

      if (!active) return;
      const countsError = followersResult.error || followingResult.error || worksResult.error;
      if (countsError) {
        setError(countsError.message);
        setLoading(false);
        return;
      }
      setCounts({
        followers: followersResult.count ?? 0,
        following: followingResult.count ?? 0,
        works: worksResult.count ?? 0,
      });

      const { data: workData, error: workError } = await supabase
        .from("works")
        .select("id, title, author_display, cover_url")
        .eq("uploaded_by", loadedProfile.user_id)
        .eq("status", "published").eq("visibility", "published")
        .order("title");
      if (!active) return;
      if (workError) {
        setError(workError.message);
        setLoading(false);
        return;
      }
      setWorks((workData ?? []) as ProfileWork[]);

      if (ownProfile && currentUserId) {
        const { data: progressData, error: progressError } = await supabase
          .from("reading_progress")
          .select("work_id, page_id, percent_complete, works(id, title, cover_url)")
          .eq("user_id", currentUserId)
          .lt("percent_complete", 100)
          .order("last_read_at", { ascending: false });
        if (!active) return;
        if (progressError) {
          setError(progressError.message);
          setLoading(false);
          return;
        }
        setProgress((progressData ?? []) as unknown as ProgressWork[]);
      }

      if (currentUserId && currentUserId !== loadedProfile.user_id) {
        const [followResult, blockResult] = await Promise.all([
          supabase.from("follows").select("id").eq("follower_id", currentUserId)
            .eq("following_id", loadedProfile.user_id).maybeSingle(),
          supabase.from("blocks").select("id").eq("blocker_id", currentUserId)
            .eq("blocked_id", loadedProfile.user_id).maybeSingle(),
        ]);
        if (!active) return;
        if (followResult.error || blockResult.error) {
          setError(followResult.error?.message ?? blockResult.error?.message ?? "Could not load social status.");
          setLoading(false);
          return;
        }
        setIsFollowing(Boolean(followResult.data));
        setIsBlocked(Boolean(blockResult.data));
      }

      setLoading(false);
    };

    void loadProfile();
    return () => {
      active = false;
    };
  }, [ownProfile, reloadToken, username]);

  const toggleFollow = async () => {
    if (!viewerId || !profile) return;
    if (!accountActive) {
      setError("Your account cannot follow readers right now. Contact ReadIt support if you think this is a mistake.");
      return;
    }
    if (viewerId === profile.user_id) return;
    if (followRequestInFlight.current) return;
    followRequestInFlight.current = true;
    setFollowUpdating(true);
    setError("");
    try {
      const result = isFollowing
        ? await supabase.from("follows").delete().eq("follower_id", viewerId).eq("following_id", profile.user_id)
        : await supabase.from("follows").insert({ follower_id: viewerId, following_id: profile.user_id });
      if (result.error) {
        setError(socialActionErrorMessage(isFollowing ? "unfollow" : "follow", result.error.message));
        return;
      }
      setIsFollowing(!isFollowing);
      setCounts((current) => ({ ...current, followers: current.followers + (isFollowing ? -1 : 1) }));
    } catch (followError) {
      setError(followError instanceof Error ? followError.message : "Could not update follow status.");
    } finally {
      followRequestInFlight.current = false;
      setFollowUpdating(false);
    }
  };

  const toggleBlock = async () => {
    if (!viewerId || !profile) return;
    if (!accountActive) {
      setError("Your account cannot block readers right now. Contact ReadIt support if you think this is a mistake.");
      return;
    }
    if (viewerId === profile.user_id) return;
    setError("");
    const result = isBlocked
      ? await supabase.from("blocks").delete().eq("blocker_id", viewerId).eq("blocked_id", profile.user_id)
      : await supabase.from("blocks").insert({ blocker_id: viewerId, blocked_id: profile.user_id });
    if (result.error) {
      setError(socialActionErrorMessage(isBlocked ? "unblock" : "block", result.error.message));
      return;
    }
    setIsBlocked(!isBlocked);
    showToast(isBlocked ? "Reader unblocked." : "Reader blocked. Their profile is hidden from you.");
  };

  if (loading) {
    return (
      <main className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-slate-100 sm:px-8">
        <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/70 p-6 text-slate-300 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)]">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-400" aria-hidden="true" />
          Loading profile...
        </div>
      </main>
    );
  }

  if (!profile) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl px-4 py-12 text-slate-100 sm:px-8">
        <div className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-8 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)]">
          <p role="alert" className="rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">{error}</p>
          {!viewerId && (
            <Link href="/login" className="mt-4 inline-block font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
              Log in
            </Link>
          )}
        </div>
      </main>
    );
  }

  const isOwnProfile = viewerId === profile.user_id;
  const blockedProfile = isBlocked && !isOwnProfile;
  const progressBooks = progress.flatMap((item) => item.works
    ? [{
        id: item.work_id,
        title: item.works.title,
        cover_url: item.works.cover_url,
        percent_complete: Number(item.percent_complete),
      }]
    : []);
  const dismissVerifiedBanner = () => {
    window.localStorage.setItem(`readit-verified-banner:${profile.user_id}`, "1");
    setShowVerifiedBanner(false);
  };

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-6 text-slate-100 sm:px-8 sm:py-8">
      <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#0b1b32]/75 shadow-[0_30px_80px_-40px_rgba(2,8,23,0.95)] backdrop-blur">
        <div className="relative h-36 overflow-hidden sm:h-52">
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              backgroundImage:
                "radial-gradient(circle at 15% 15%, rgba(59, 130, 246, 0.55), transparent 42%), radial-gradient(circle at 82% 35%, rgba(6, 182, 212, 0.32), transparent 38%), linear-gradient(135deg, #0a1d3b 0%, #0d2a55 48%, #071426 100%)",
            }}
          />
          {profile.background_image_url && (
            <Image
              src={profile.background_image_url}
              alt=""
              fill
              unoptimized
              sizes="(max-width: 640px) 100vw, 1152px"
              className="object-cover"
              onError={(event) => {
                event.currentTarget.style.opacity = "0";
              }}
            />
          )}
          <div aria-hidden="true" className="profile-banner-fade absolute inset-0" />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-slate-950/15 via-transparent to-[#0b1b32]/55"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                "linear-gradient(rgba(148, 163, 184, 0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.16) 1px, transparent 1px)",
              backgroundSize: "44px 44px",
              maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.9), transparent)",
            }}
          />
          <div aria-hidden="true" className="absolute -left-16 -top-20 h-56 w-56 rounded-full bg-blue-500/25 blur-3xl" />
          <div aria-hidden="true" className="absolute -right-10 bottom-0 h-48 w-48 rounded-full bg-cyan-400/15 blur-3xl" />
          <span className="absolute left-5 top-5 z-10 inline-flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/30 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-blue-100 backdrop-blur sm:left-8 sm:top-6">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.9)]" />
            ReadIt profile
          </span>
        </div>

        <div className="relative px-5 pb-6 sm:px-8 sm:pb-8">
          <div className="-mt-12 flex flex-col gap-5 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <ProfileAvatar key={profile.avatar_url ?? "placeholder"} src={profile.avatar_url} name={profile.display_name || profile.username} />
              <div className="min-w-0 pb-1">
                <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                  {profile.display_name || profile.username}
                </h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <p className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400">
                    <span>@{profile.username}</span>
                    {profile.is_verified && <VerifiedBadge className="h-4 w-4" />}
                  </p>
                  {profile.is_private && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="4" y="10" width="16" height="10" rx="2.5" />
                        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                      </svg>
                      Private profile
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isOwnProfile && (
                <Link
                  href="/me/edit"
                  aria-label="Edit profile"
                  title="Edit profile"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                  </svg>
                  Edit profile
                </Link>
              )}
              {!isOwnProfile && viewerId ? (
                <>
                  {!isBlocked && (
                    <button
                      onClick={toggleFollow}
                      disabled={!accountActive || followUpdating}
                      title={!accountActive ? "Your account is not active." : undefined}
                      className={`rounded-xl px-5 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${
                        isFollowing
                          ? "border border-blue-400/25 bg-blue-500/10 text-blue-200 hover:bg-blue-500/20"
                          : "bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] hover:from-blue-500 hover:to-blue-400"
                      }`}
                    >
                      {followUpdating ? "Updating..." : isFollowing ? "Following" : "+ Follow"}
                    </button>
                  )}
                  <button
                    onClick={toggleBlock}
                    disabled={!accountActive}
                    title={!accountActive ? "Your account is not active." : undefined}
                    className="rounded-xl border border-white/10 bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isBlocked ? "Unblock" : "Block"}
                  </button>
                </>
              ) : !isOwnProfile ? (
                <Link
                  href="/login"
                  className="rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400"
                >
                  Log in to follow
                </Link>
              ) : null}
            </div>
          </div>

          {profile.bio && (
            <p className="mt-5 max-w-2xl whitespace-pre-wrap text-sm leading-7 text-slate-300">
              {profile.bio}
            </p>
          )}

          <dl className="mt-6 grid max-w-md grid-cols-3 gap-3">
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] px-3 py-4 text-center">
              <dd className="text-2xl font-black tracking-tight text-white">{counts.works}</dd>
              <dt className="mt-0.5 text-xs font-medium text-slate-400">Books</dt>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] px-3 py-4 text-center transition hover:border-blue-400/25 hover:bg-blue-500/[0.08]">
              <dd className="text-2xl font-black tracking-tight text-white">
                <Link href={`/u/${encodeURIComponent(profile.username)}/followers`} className="transition hover:text-blue-200">
                  {counts.followers}
                </Link>
              </dd>
              <dt className="mt-0.5 text-xs font-medium text-slate-400">
                <Link href={`/u/${encodeURIComponent(profile.username)}/followers`} className="transition hover:text-blue-200">
                  Followers
                </Link>
              </dt>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] px-3 py-4 text-center transition hover:border-blue-400/25 hover:bg-blue-500/[0.08]">
              <dd className="text-2xl font-black tracking-tight text-white">
                <Link href={`/u/${encodeURIComponent(profile.username)}/following`} className="transition hover:text-blue-200">
                  {counts.following}
                </Link>
              </dd>
              <dt className="mt-0.5 text-xs font-medium text-slate-400">
                <Link href={`/u/${encodeURIComponent(profile.username)}/following`} className="transition hover:text-blue-200">
                  Following
                </Link>
              </dt>
            </div>
          </dl>

        </div>
      </section>

      {showVerifiedBanner && isOwnProfile && (
        <section
          role="status"
          className="mt-4 flex flex-wrap items-center gap-4 rounded-2xl border border-blue-400/25 bg-gradient-to-r from-blue-500/15 via-sky-500/10 to-cyan-400/10 p-4 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur sm:p-5"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-blue-300/30 bg-blue-500/15 text-blue-200">
            <VerifiedBadge className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-white">Your profile is verified</h2>
            <p className="mt-1 text-sm leading-6 text-slate-300">
              The blue verified badge now appears beside your name across ReadIt. Thanks for being part of the community.
            </p>
          </div>
          <button
            type="button"
            onClick={dismissVerifiedBanner}
            className="rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.1] hover:text-white"
          >
            Dismiss
          </button>
        </section>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </p>
      )}

      {blockedProfile ? (
        <p className="mt-6 rounded-2xl border border-white/10 bg-[#0b1b32]/65 p-6 text-sm text-slate-300">
          You blocked this reader. Unblock them to view their profile content.
        </p>
      ) : (
        <>
          <nav aria-label="Profile sections" className="mt-7 flex gap-7 overflow-x-auto border-b border-white/10">
            {([
              ["shelves", "Shelves"],
              ["books", "Books"],
            ] as const).map(([tab, label]) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                aria-current={activeTab === tab ? "page" : undefined}
                className={`shrink-0 border-b-2 px-1 pb-3 text-sm font-semibold transition ${
                  activeTab === tab
                    ? "border-blue-400 text-blue-200"
                    : "border-transparent text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {activeTab === "shelves" && (
            <>
              {isOwnProfile && (
                <BookShelf title="In progress" books={progressBooks} />
              )}
              <BookShelf title="Published books" books={works} />
            </>
          )}

          {activeTab === "books" && (
            isOwnProfile ? (
              <>
                <BookShelf
                  title="Books in progress"
                  books={progressBooks}
                  action={{ href: "/upload", label: "Upload a book" }}
                />
                <BookShelf title="Books you uploaded" books={works} />
              </>
            ) : (
              <p className="mt-6 rounded-2xl border border-white/10 bg-[#0b1b32]/65 p-5 text-sm text-slate-400">
                Books in progress are only visible to the profile owner.
              </p>
            )
          )}
        </>
      )}
    </main>
  );
}
