"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";

type Profile = {
  user_id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_private: boolean;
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
        <h2 className="text-xl font-bold text-slate-900">{title}</h2>
        {action && (
          <Link href={action.href} className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-700">
            <span aria-hidden="true" className="text-lg leading-none">+</span>
            {action.label}
          </Link>
        )}
      </div>
      {books.length === 0 ? (
        <p className="rounded-xl bg-white px-4 py-5 text-sm text-slate-500">
          Nothing here yet.
        </p>
      ) : (
        <ul className="flex snap-x gap-4 overflow-x-auto pb-4">
          {books.map((book) => (
            <li key={book.id} className="w-32 shrink-0 snap-start sm:w-36">
              <Link href={`/works/${book.id}`} className="group block">
                <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-gradient-to-br from-amber-100 via-orange-100 to-rose-200 shadow-sm transition group-hover:-translate-y-1 group-hover:shadow-md">
                  {book.cover_url && (
                    <img
                      src={book.cover_url}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 z-10 h-full w-full object-cover"
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                  <span className="absolute inset-0 z-0 flex items-center justify-center p-3 text-center font-serif text-sm font-bold text-slate-800">
                    {book.title}
                  </span>
                  {typeof book.percent_complete === "number" && (
                    <span className="absolute inset-x-0 bottom-0 z-20 h-1.5 bg-black/15">
                      <span
                        className="block h-full bg-emerald-500"
                        style={{ width: `${Math.min(100, Math.max(0, book.percent_complete))}%` }}
                      />
                    </span>
                  )}
                </div>
                <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-slate-900 group-hover:text-blue-700">
                  {book.title}
                </h3>
                {book.author_display && (
                  <p className="mt-1 truncate text-xs text-slate-500">{book.author_display}</p>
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
      className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-2xl font-bold text-blue-700 sm:h-20 sm:w-20"
    >
      <span>{initial}</span>
      {src && (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      )}
    </div>
  );
}

export default function ProfileView({ username, ownProfile = false }: ProfileViewProps) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [works, setWorks] = useState<ProfileWork[]>([]);
  const [progress, setProgress] = useState<ProgressWork[]>([]);
  const [counts, setCounts] = useState({ followers: 0, following: 0, works: 0 });
  const [isFollowing, setIsFollowing] = useState(false);
  const [followUpdating, setFollowUpdating] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>("shelves");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const followRequestInFlight = useRef(false);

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

      const currentUserId = authData.user?.id ?? null;
      if (active) setViewerId(currentUserId);
      if (active) setVerified(Boolean(authData.user?.email_confirmed_at));

      const profileQuery = supabase
        .from("profiles")
        .select("user_id, username, display_name, bio, avatar_url, is_private");
      const { data: profileData, error: profileError } = ownProfile
        ? currentUserId
          ? await profileQuery.eq("user_id", currentUserId).maybeSingle()
          : { data: null, error: null }
        : await profileQuery.eq("username", username ?? "").maybeSingle();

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
  }, [ownProfile, username]);

  const toggleFollow = async () => {
    if (!viewerId || !verified || !profile) {
      setError("Sign in and verify your email to follow readers.");
      return;
    }
    if (followRequestInFlight.current) return;
    followRequestInFlight.current = true;
    setFollowUpdating(true);
    setError("");
    try {
      const result = isFollowing
        ? await supabase.from("follows").delete().eq("follower_id", viewerId).eq("following_id", profile.user_id)
        : await supabase.from("follows").insert({ follower_id: viewerId, following_id: profile.user_id });
      if (result.error) {
        setError(result.error.message);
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
    if (!viewerId || !verified || !profile) {
      setError("Sign in and verify your email to block readers.");
      return;
    }
    setError("");
    const result = isBlocked
      ? await supabase.from("blocks").delete().eq("blocker_id", viewerId).eq("blocked_id", profile.user_id)
      : await supabase.from("blocks").insert({ blocker_id: viewerId, blocked_id: profile.user_id });
    if (result.error) {
      setError(result.error.message);
      return;
    }
    setIsBlocked(!isBlocked);
    setNotice(isBlocked ? "Reader unblocked." : "Reader blocked. Their profile is hidden from you.");
  };

  if (loading) {
    return <main className="mx-auto min-h-screen max-w-4xl p-8">Loading profile...</main>;
  }

  if (!profile) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl p-8">
        <p role="alert" className="text-red-600">{error}</p>
        {!viewerId && <Link className="mt-4 inline-block text-blue-700 hover:underline" href="/login">Log in</Link>}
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

  return (
    <main className="mx-auto min-h-screen max-w-6xl bg-[#fffaf4] px-4 py-6 sm:px-8">
      <section className="rounded-2xl border border-orange-100 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-4">
            <ProfileAvatar key={profile.avatar_url ?? "placeholder"} src={profile.avatar_url} name={profile.display_name || profile.username} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                  {profile.display_name || profile.username}
                </h1>
                {isOwnProfile && (
                  <Link
                    href="/me/edit"
                    aria-label="Edit profile"
                    title="Edit profile"
                    className="rounded-full p-2 text-slate-500 transition hover:bg-orange-50 hover:text-orange-700"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                    </svg>
                  </Link>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-500">@{profile.username}</p>
              {profile.is_private && (
                <p className="mt-1 text-xs font-medium text-slate-500">Private profile</p>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-3 divide-x rounded-xl bg-orange-50 py-3 text-center sm:min-w-72">
            <div className="px-2">
              <dd className="text-xl font-bold text-slate-900">{counts.works}</dd>
              <dt className="text-xs text-slate-500 sm:text-sm">Books</dt>
            </div>
            <div className="px-2">
              <dd className="text-xl font-bold text-slate-900">
                <Link href={`/u/${encodeURIComponent(profile.username)}/followers`} className="hover:text-orange-700">{counts.followers}</Link>
              </dd>
              <dt className="text-xs text-slate-500 sm:text-sm">
                <Link href={`/u/${encodeURIComponent(profile.username)}/followers`} className="hover:text-orange-700">Followers</Link>
              </dt>
            </div>
            <div className="px-2">
              <dd className="text-xl font-bold text-slate-900">
                <Link href={`/u/${encodeURIComponent(profile.username)}/following`} className="hover:text-orange-700">{counts.following}</Link>
              </dd>
              <dt className="text-xs text-slate-500 sm:text-sm">
                <Link href={`/u/${encodeURIComponent(profile.username)}/following`} className="hover:text-orange-700">Following</Link>
              </dt>
            </div>
          </dl>
        </div>

        {profile.bio && (
          <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {profile.bio}
          </p>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          {!isOwnProfile && viewerId ? (
            <>
              {!isBlocked && (
                <button onClick={toggleFollow} disabled={!verified || followUpdating}
                  className="rounded-lg bg-orange-600 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                  {followUpdating ? "Updating..." : isFollowing ? "Following" : "+ Follow"}
                </button>
              )}
              <button onClick={toggleBlock}
                className="rounded-lg border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                {isBlocked ? "Unblock" : "Block"}
              </button>
            </>
          ) : !isOwnProfile ? (
            <Link href="/login" className="rounded-lg bg-orange-600 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-700">
              Log in to follow
            </Link>
          ) : null}
        </div>
        {!isOwnProfile && viewerId && !verified && (
          <p className="mt-3 text-sm text-amber-700">Verify your email before following or blocking readers.</p>
        )}
      </section>

      {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 text-green-700">{notice}</p>}

      {blockedProfile ? (
        <p className="mt-6 rounded-xl bg-white p-5 text-slate-700">
          You blocked this reader. Unblock them to view their profile content.
        </p>
      ) : (
        <>
          <nav aria-label="Profile sections" className="mt-6 flex gap-7 overflow-x-auto border-b border-orange-200">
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
                    ? "border-orange-600 text-orange-700"
                    : "border-transparent text-slate-500 hover:text-slate-800"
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
              <p className="mt-6 rounded-xl bg-white p-5 text-sm text-slate-600">
                Books in progress are only visible to the profile owner.
              </p>
            )
          )}
        </>
      )}
    </main>
  );
}
