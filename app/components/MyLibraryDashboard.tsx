"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { supabase } from "../supabase";
import VerifiedBadge from "./VerifiedBadge";
import { isActiveReaderAccount } from "../lib/readerEligibility";
import { showErrorToast, showToast } from "../lib/toast";

type Book = {
  id: string;
  title: string;
  author_display: string | null;
  cover_url: string | null;
};

type ReadingProgress = {
  work_id: string;
  page_id: string;
  percent_complete: number;
  last_read_at: string;
  works: Book | null;
};

type ShelfBook = {
  work_id: string;
  works: Book | null;
};

type Shelf = {
  id: string;
  name: string;
  created_at: string;
  shelf_books: ShelfBook[];
};

type SavedQuote = {
  id: string;
  quote_text: string;
  created_at: string;
  works: Pick<Book, "id" | "title"> | null;
};

type Review = {
  id: string;
  rating: number;
  body: string | null;
  created_at: string;
  works: Pick<Book, "id" | "title"> | null;
};

type ReadingSession = {
  started_at: string;
  duration_seconds: number;
};

type LibraryProfile = {
  display_name: string | null;
  username: string;
  avatar_url: string | null;
  is_verified?: boolean | null;
};

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

function BookCover({ book, className = "" }: { book: Book; className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-xl bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 ring-1 ring-white/10 ${className}`}>
      {book.cover_url ? (
        <Image
          src={book.cover_url}
          alt={`Cover of ${book.title}`}
          fill
          unoptimized
          sizes="(max-width: 640px) 35vw, 150px"
          className="object-cover"
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center p-3 text-center font-serif text-sm font-bold leading-snug text-white/90">
          {book.title}
        </span>
      )}
    </div>
  );
}

function SectionTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="mb-4">
      <h2 className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white">
        <span aria-hidden="true" className="h-4 w-1 rounded-full bg-gradient-to-b from-blue-300 to-cyan-400" />
        {title}
      </h2>
      {detail && <p className="mt-1 pl-3.5 text-sm text-slate-400">{detail}</p>}
    </div>
  );
}

export default function MyLibraryDashboard() {
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<LibraryProfile | null>(null);
  const [catalog, setCatalog] = useState<Book[]>([]);
  const [progress, setProgress] = useState<ReadingProgress[]>([]);
  const [sessions, setSessions] = useState<ReadingSession[]>([]);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [quotes, setQuotes] = useState<SavedQuote[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [socialCounts, setSocialCounts] = useState({ followers: 0, following: 0 });
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [shelfName, setShelfName] = useState("");
  const [shelfSearch, setShelfSearch] = useState("");
  const [activityRange, setActivityRange] = useState<7 | 30>(7);
  const [showAllJourney, setShowAllJourney] = useState(false);
  const [showAllQuotes, setShowAllQuotes] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [todayDate, setTodayDate] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadLibrary = async () => {
      setLoading(true);
      setLoadFailed(false);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        if (authError.name !== "AuthSessionMissingError") {
          showErrorToast(authError.message, "Could not check your sign-in state.");
        }
        setLoading(false);
        return;
      }
      if (!authData.user) {
        setLoading(false);
        return;
      }

      const currentUserId = authData.user.id;
      setUserId(currentUserId);
      setTodayDate(dateKey(new Date()));
      const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
      const [
        profileResult,
        catalogResult,
        progressResult,
        sessionsResult,
        shelvesResult,
        quotesResult,
        reviewsResult,
        followersResult,
        followingResult,
      ] = await Promise.all([
        supabase.from("profiles").select("display_name, username, avatar_url, is_verified")
          .eq("user_id", currentUserId).maybeSingle(),
        supabase.from("works").select("id, title, author_display, cover_url")
          .eq("status", "published").eq("visibility", "published")
          .order("title").limit(100),
        supabase.from("reading_progress")
          .select("work_id, page_id, percent_complete, last_read_at, works(id, title, author_display, cover_url)")
          .eq("user_id", currentUserId).order("last_read_at", { ascending: false }),
        supabase.from("reading_sessions").select("started_at, duration_seconds")
          .eq("user_id", currentUserId).gte("started_at", since).order("started_at"),
        supabase.from("library_shelves")
          .select("id, name, created_at, shelf_books(work_id, works(id, title, author_display, cover_url))")
          .eq("user_id", currentUserId).order("created_at"),
        supabase.from("saved_quotes")
          .select("id, quote_text, created_at, works(id, title)")
          .eq("user_id", currentUserId).order("created_at", { ascending: false }),
        supabase.from("reviews")
          .select("id, rating, body, created_at, works(id, title)")
          .eq("user_id", currentUserId).is("deleted_at", null).not("body", "is", null)
          .order("created_at", { ascending: false }),
        supabase.from("follows").select("id", { count: "exact", head: true })
          .eq("following_id", currentUserId),
        supabase.from("follows").select("id", { count: "exact", head: true })
          .eq("follower_id", currentUserId),
      ]);

      if (!active) return;
      const queryError = profileResult.error
        || catalogResult.error
        || progressResult.error
        || sessionsResult.error
        || shelvesResult.error
        || quotesResult.error
        || reviewsResult.error
        || followersResult.error
        || followingResult.error;
      if (queryError) {
        showErrorToast(queryError.message, "Could not load your library.");
        setLoadFailed(true);
        setLoading(false);
        return;
      }

      const authUser = authData.user;
      setProfile(profileResult.data
        ? profileResult.data as LibraryProfile
        : { display_name: authUser.user_metadata.display_name ?? null, username: "reader", avatar_url: null });
      setCatalog((catalogResult.data ?? []) as Book[]);
      setProgress((progressResult.data ?? []) as unknown as ReadingProgress[]);
      setSessions((sessionsResult.data ?? []) as ReadingSession[]);
      setShelves((shelvesResult.data ?? []) as unknown as Shelf[]);
      setQuotes((quotesResult.data ?? []) as unknown as SavedQuote[]);
      setReviews((reviewsResult.data ?? []) as unknown as Review[]);
      setSocialCounts({
        followers: followersResult.count ?? 0,
        following: followingResult.count ?? 0,
      });
      setLoading(false);
    };

    void loadLibrary();
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  const activeProgress = progress.filter((item) => Number(item.percent_complete) < 100 && item.works);
  const completedCount = progress.filter((item) => Number(item.percent_complete) >= 100).length;

  const activityDays = useMemo(() => {
    if (!todayDate) return [];
    const end = new Date(`${todayDate}T00:00:00.000Z`);
    const secondsByDate = new Map<string, number>();
    for (const session of sessions) {
      const key = dateKey(new Date(session.started_at));
      secondsByDate.set(key, (secondsByDate.get(key) ?? 0) + Number(session.duration_seconds));
    }

    return Array.from({ length: activityRange }, (_, index) => {
      const date = new Date(end);
      date.setUTCDate(end.getUTCDate() - (activityRange - index - 1));
      const key = dateKey(date);
      return {
        date: key,
        label: activityRange === 7
          ? date.toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })
          : date.toLocaleDateString(undefined, { day: "numeric", timeZone: "UTC" }),
        minutes: Math.round((secondsByDate.get(key) ?? 0) / 60),
      };
    });
  }, [activityRange, sessions, todayDate]);

  const averageMinutes = useMemo(() => {
    if (!todayDate) return 0;
    const start = new Date(`${todayDate}T00:00:00.000Z`);
    start.setUTCDate(start.getUTCDate() - 6);
    const seconds = sessions.reduce((total, session) => {
      return new Date(session.started_at) >= start ? total + Number(session.duration_seconds) : total;
    }, 0);
    return Math.round(seconds / 60 / 7);
  }, [sessions, todayDate]);

  const readingStreak = useMemo(() => {
    if (!todayDate) return 0;
    const activeDates = new Set(sessions.map((session) => dateKey(new Date(session.started_at))));
    const cursor = new Date(`${todayDate}T00:00:00.000Z`);
    if (!activeDates.has(dateKey(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
    let count = 0;
    while (activeDates.has(dateKey(cursor))) {
      count += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    return count;
  }, [sessions, todayDate]);

  const visibleShelves = shelves.filter((shelf) =>
    shelf.name.toLowerCase().includes(shelfSearch.trim().toLowerCase()));
  const chartMax = Math.max(10, ...activityDays.map((day) => day.minutes));
  const profileName = profile?.display_name || profile?.username || "Reader";

  const createShelf = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!userId) return;
    const name = shelfName.trim();
    if (!name) return;

    const eligibility = await isActiveReaderAccount();
    if (eligibility.error) {
      showErrorToast(eligibility.error, "Could not check your account status.");
      return;
    }
    if (!eligibility.active) {
      showErrorToast("Your account must be active to manage your library.");
      return;
    }

    const { data, error: createError } = await supabase.from("library_shelves")
      .insert({ user_id: userId, name })
      .select("id, name, created_at, shelf_books(work_id, works(id, title, author_display, cover_url))")
      .single();
    if (createError) {
      showErrorToast(createError.message, "Could not create that shelf.");
      return;
    }
    setShelves((current) => [...current, data as unknown as Shelf]);
    setShelfName("");
    showToast(`"${name}" shelf created.`);
  };

  const addBookToShelf = async (shelfId: string, book: Book) => {
    const eligibility = await isActiveReaderAccount();
    if (eligibility.error) {
      showErrorToast(eligibility.error, "Could not check your account status.");
      return;
    }
    if (!eligibility.active) {
      showErrorToast("Your account must be active to manage your library.");
      return;
    }

    const { error: addError } = await supabase.from("shelf_books").insert({
      shelf_id: shelfId,
      work_id: book.id,
    });
    if (addError) {
      showErrorToast(addError.message, "Could not add this book to your shelf.");
      return;
    }
    setShelves((current) => current.map((shelf) => shelf.id === shelfId
      ? { ...shelf, shelf_books: [...shelf.shelf_books, { work_id: book.id, works: book }] }
      : shelf));
    showToast(`"${book.title}" added to your shelf.`);
  };

  const removeBookFromShelf = async (shelfId: string, bookId: string) => {
    const { error: removeError } = await supabase.from("shelf_books")
      .delete().eq("shelf_id", shelfId).eq("work_id", bookId);
    if (removeError) {
      showErrorToast(removeError.message, "Could not remove this book from your shelf.");
      return;
    }
    setShelves((current) => current.map((shelf) => shelf.id === shelfId
      ? { ...shelf, shelf_books: shelf.shelf_books.filter((book) => book.work_id !== bookId) }
      : shelf));
  };

  const deleteQuote = async (quoteId: string) => {
    const { error: deleteError } = await supabase.from("saved_quotes")
      .delete().eq("id", quoteId).eq("user_id", userId);
    if (deleteError) {
      showErrorToast(deleteError.message, "Could not delete this quote.");
      return;
    }
    setQuotes((current) => current.filter((quote) => quote.id !== quoteId));
  };

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center px-4 text-slate-100">
        <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 text-slate-300 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)]">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-400" aria-hidden="true" />
          Loading your library...
        </div>
      </main>
    );
  }

  if (loadFailed) {
    return (
      <main className="grid min-h-[75vh] place-items-center px-4 py-10 text-slate-100">
        <section className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#0b1b32]/80 p-8 text-center shadow-[0_32px_80px_-38px_rgba(0,0,0,0.9)] backdrop-blur">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-slate-300">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16.5v.01" />
            </svg>
          </span>
          <h1 className="mt-4 text-xl font-bold text-white">Your library could not load</h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">We could not load your library right now. Check your connection and try again.</p>
          <button
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            className="mt-5 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400"
          >
            Try again
          </button>
        </section>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="grid min-h-[75vh] place-items-center px-4 py-10 text-slate-100">
        <section className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0b1b32]/80 p-8 text-center shadow-[0_32px_80px_-38px_rgba(0,0,0,0.9)] backdrop-blur">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-blue-400/20 bg-blue-500/10 text-blue-300">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
              <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
            </svg>
          </span>
          <h1 className="mt-5 text-2xl font-black tracking-tight text-white">Your library is waiting</h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">Sign in to see your reading progress, shelves, saved quotes, and activity.</p>
          <Link href="/login" className="mt-6 inline-flex rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3 text-sm font-semibold text-white shadow-[0_16px_38px_-16px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400">
            Log in
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main id="top" className="min-h-screen text-slate-100">
      <div className="mx-auto min-h-screen max-w-[1400px]">
        <header className="border-b border-white/10 bg-[#071222]/45 px-4 py-5 backdrop-blur sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-blue-300">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.9)]" />
                ReadIt
              </p>
              <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">My Library</h1>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <div className="hidden text-right md:block">
                <p className="text-xs font-semibold text-slate-300">
                  {socialCounts.followers} followers · {socialCounts.following} following
                </p>
                <p className="inline-flex items-center justify-end gap-1.5 text-xs text-slate-500">
                  <span>{profileName}</span>
                  {profile?.is_verified && <VerifiedBadge className="h-3.5 w-3.5" />}
                </p>
              </div>
              <div className="relative grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 via-sky-500 to-cyan-400 font-bold text-white ring-2 ring-white/15">
                {profile?.avatar_url ? (
                  <Image src={profile.avatar_url} alt="" fill unoptimized sizes="40px" className="object-cover" />
                ) : (
                  <span>{profileName.charAt(0).toUpperCase()}</span>
                )}
              </div>
            </div>
          </div>
        </header>

        <nav aria-label="Library sections" className="flex gap-2 overflow-x-auto border-b border-white/10 bg-[#071222]/30 px-4 py-3 lg:hidden">
          <a href="#currently-reading" className="shrink-0 rounded-full border border-blue-400/25 bg-blue-500/15 px-3 py-1.5 text-xs font-semibold text-blue-200">
            Reading
          </a>
          <a href="#activity" className="shrink-0 rounded-full border border-white/10 bg-white/[0.035] px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.07] hover:text-white">
            Activity
          </a>
          <a href="#shelves" className="shrink-0 rounded-full border border-white/10 bg-white/[0.035] px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.07] hover:text-white">
            Shelves
          </a>
          <a href="#quotes" className="shrink-0 rounded-full border border-white/10 bg-white/[0.035] px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.07] hover:text-white">
            Quotes
          </a>
        </nav>

        <div className="space-y-7 p-4 sm:p-7">
          <section aria-label="Reading statistics" className="grid gap-4 sm:grid-cols-3">
            <article className="rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_24px_60px_-38px_rgba(2,8,23,0.95)] backdrop-blur">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-400">Average reading / day</p>
                  <p className="mt-2 text-3xl font-black tracking-tight text-white">{formatMinutes(averageMinutes)}</p>
                  <p className="mt-1 text-xs text-slate-500">Last 7 days</p>
                </div>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-blue-400/20 bg-blue-500/10 text-blue-300">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                </span>
              </div>
            </article>
            <article className="rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_24px_60px_-38px_rgba(2,8,23,0.95)] backdrop-blur">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-400">Books completed</p>
                  <p className="mt-2 text-3xl font-black tracking-tight text-white">{completedCount}</p>
                  <p className="mt-1 text-xs text-slate-500">Based on saved reading progress</p>
                </div>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-500/10 text-emerald-300">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
              </div>
            </article>
            <article className="rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_24px_60px_-38px_rgba(2,8,23,0.95)] backdrop-blur">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-400">Current reading streak</p>
                  <p className="mt-2 text-3xl font-black tracking-tight text-white">
                    {readingStreak} <span className="text-base font-semibold text-slate-400">days</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Days with recorded reading time</p>
                </div>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-orange-400/20 bg-orange-500/10 text-orange-300">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22c4 0 7-2.7 7-7 0-2.8-1.7-5.2-3.4-7.2-.7-.9-1.8-.5-1.8.6 0 1.6-.9 2.7-2 2.7-.9 0-1.2-.9-1.2-2C10.6 7.6 12 5 12 3c-3.7 2.2-7 6.2-7 12 0 4.3 3 7 7 7Z" />
                  </svg>
                </span>
              </div>
            </article>
          </section>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.9fr)]">
            <section
              id="currently-reading"
              className="min-w-0 scroll-mt-24 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6"
            >
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <SectionTitle title="Continue reading" detail="Pick up where you left off." />
                <Link href="/search" className="text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
                  Discover books
                </Link>
              </div>
              {activeProgress.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.025] px-5 py-10 text-center">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-400/20 bg-blue-500/10 text-blue-300">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
                      <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
                    </svg>
                  </span>
                  <p className="mt-3 font-semibold text-white">Your reading journey starts here</p>
                  <p className="mt-1 text-sm text-slate-400">Open a book and your progress will appear in this space.</p>
                  <Link
                    href="/search"
                    className="mt-4 inline-flex rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400"
                  >
                    Browse books
                  </Link>
                </div>
              ) : (
                <ul className="flex snap-x gap-4 overflow-x-auto pb-2">
                  {activeProgress.slice(0, 8).map((item) => {
                    const book = item.works;
                    if (!book) return null;
                    return (
                      <li key={item.work_id} className="w-36 shrink-0 snap-start sm:w-40">
                        <Link href={`/works/${item.work_id}/read`} className="group block">
                          <BookCover
                            book={book}
                            className="aspect-[2/3] shadow-[0_18px_36px_-18px_rgba(0,0,0,0.8)] transition group-hover:-translate-y-1 group-hover:shadow-[0_22px_44px_-18px_rgba(37,99,235,0.45)]"
                          />
                          <h3 className="mt-2.5 line-clamp-2 text-sm font-semibold leading-snug text-white transition group-hover:text-blue-200">
                            {book.title}
                          </h3>
                          <p className="mt-1 text-xs text-slate-500">{Math.round(Number(item.percent_complete))}% complete</p>
                          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/10">
                            <span
                              className="block h-full rounded-full bg-gradient-to-r from-blue-400 to-cyan-300"
                              style={{ width: `${Math.min(100, Math.max(0, Number(item.percent_complete)))}%` }}
                            />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section
              id="activity"
              className="scroll-mt-24 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6"
            >
              <div className="mb-5 flex items-start justify-between gap-3">
                <SectionTitle title="Reading activity" detail="Minutes spent reading." />
                <select
                  aria-label="Activity chart range"
                  value={activityRange}
                  onChange={(event) => setActivityRange(Number(event.target.value) as 7 | 30)}
                  className="rounded-xl border border-white/10 bg-[#08162b] px-3 py-2 text-xs font-semibold text-slate-200 focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                >
                  <option value={7}>7 days</option>
                  <option value={30}>30 days</option>
                </select>
              </div>
              <div
                role="img"
                aria-label={`${activityRange}-day reading activity chart`}
                className="flex h-40 items-end gap-1.5 border-b border-l border-white/10 px-2 pb-2"
              >
                {activityDays.map((day) => (
                  <div key={day.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2" title={`${day.date}: ${day.minutes} minutes`}>
                    <span
                      className="w-full rounded-t-md bg-gradient-to-t from-blue-600 to-cyan-300 transition-all"
                      style={{ height: `${day.minutes ? Math.max(8, (day.minutes / chartMax) * 100) : 2}%` }}
                    />
                    {(activityRange === 7 || Number(day.label) % 5 === 0) && (
                      <span className="text-[10px] text-slate-500">{day.label}</span>
                    )}
                  </div>
                ))}
              </div>
              {sessions.length === 0 && (
                <p className="mt-3 text-xs leading-5 text-slate-500">
                  Reading time starts tracking while you read a book in the reader.
                </p>
              )}
            </section>
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.9fr)]">
            <section
              id="shelves"
              className="scroll-mt-24 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6"
            >
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <SectionTitle title="Your shelves" detail="Organize books into personal collections." />
                <input
                  value={shelfSearch}
                  onChange={(event) => setShelfSearch(event.target.value)}
                  aria-label="Search shelves"
                  placeholder="Search shelves..."
                  className="w-full rounded-xl border border-white/10 bg-[#08162b] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15 sm:w-48"
                />
              </div>

              <form onSubmit={createShelf} className="mb-5 flex flex-col gap-2 sm:flex-row">
                <input
                  id="new-shelf"
                  value={shelfName}
                  onChange={(event) => setShelfName(event.target.value)}
                  maxLength={60}
                  aria-label="New shelf name"
                  placeholder="Name a new shelf"
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#08162b] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                />
                <button
                  type="submit"
                  disabled={!shelfName.trim()}
                  className="rounded-xl border border-dashed border-blue-400/30 bg-blue-500/10 px-4 py-2.5 text-sm font-semibold text-blue-200 transition hover:bg-blue-500/15 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  + New shelf
                </button>
              </form>

              {visibleShelves.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-white/15 bg-white/[0.025] px-4 py-8 text-center text-sm text-slate-400">
                  {shelfSearch ? "No shelves match that search." : "Create your first shelf to organize your books."}
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {visibleShelves.map((shelf) => {
                    const availableBooks = catalog.filter((book) =>
                      !shelf.shelf_books.some((shelfBook) => shelfBook.work_id === book.id));
                    return (
                      <article key={shelf.id} className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-semibold text-white">{shelf.name}</h3>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {shelf.shelf_books.length} {shelf.shelf_books.length === 1 ? "book" : "books"}
                            </p>
                          </div>
                        </div>
                        <label className="mt-3 block">
                          <span className="sr-only">Add a book to {shelf.name}</span>
                          <select
                            value=""
                            onChange={(event) => {
                              const book = availableBooks.find((candidate) => candidate.id === event.target.value);
                              if (book) void addBookToShelf(shelf.id, book);
                            }}
                            className="w-full rounded-xl border border-white/10 bg-[#08162b] px-3 py-2 text-xs text-slate-200 focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                          >
                            <option value="">Add a book...</option>
                            {availableBooks.map((book) => <option key={book.id} value={book.id}>{book.title}</option>)}
                          </select>
                        </label>
                        {shelf.shelf_books.length > 0 ? (
                          <ul className="mt-3 space-y-2">
                            {shelf.shelf_books.slice(0, 4).map((shelfBook) => (
                              <li key={shelfBook.work_id} className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.035] px-3 py-2">
                                <Link
                                  href={`/works/${shelfBook.work_id}`}
                                  className="min-w-0 truncate text-xs font-medium text-slate-300 transition hover:text-blue-200"
                                >
                                  {shelfBook.works?.title ?? "Book"}
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => void removeBookFromShelf(shelf.id, shelfBook.work_id)}
                                  aria-label={`Remove ${shelfBook.works?.title ?? "book"} from ${shelf.name}`}
                                  className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300"
                                >
                                  Remove
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-3 text-xs text-slate-500">Add a book to get this shelf started.</p>
                        )}
                        {shelf.shelf_books.length > 4 && (
                          <p className="mt-2 text-xs text-slate-500">Showing 4 of {shelf.shelf_books.length} books</p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section
              id="journey"
              className="scroll-mt-24 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6"
            >
              <div className="flex items-start justify-between gap-2">
                <SectionTitle title="Reading journey" detail="Your latest books and progress." />
                {activeProgress.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllJourney((current) => !current)}
                    className="shrink-0 text-xs font-semibold text-blue-300 transition hover:text-blue-200 hover:underline"
                  >
                    {showAllJourney ? "Show less" : "Show all"}
                  </button>
                )}
              </div>
              {activeProgress.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-white/15 bg-white/[0.025] px-4 py-8 text-center text-sm text-slate-400">
                  Books you start reading will show up here.
                </p>
              ) : (
                <ul className="space-y-3">
                  {activeProgress.slice(0, showAllJourney ? activeProgress.length : 5).map((item) => (
                    <li key={item.work_id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
                      {item.works && <BookCover book={item.works} className="h-16 w-11 shrink-0 shadow-[0_14px_28px_-14px_rgba(0,0,0,0.8)]" />}
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/works/${item.work_id}/read`}
                          className="line-clamp-1 text-sm font-semibold text-white transition hover:text-blue-200"
                        >
                          {item.works?.title ?? "Book"}
                        </Link>
                        <p className="mt-1 text-xs text-slate-500">{Math.round(Number(item.percent_complete))}% complete</p>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-blue-400 to-cyan-300"
                            style={{ width: `${Math.min(100, Math.max(0, Number(item.percent_complete)))}%` }}
                          />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <section
              id="quotes"
              className="scroll-mt-24 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6"
            >
              <div className="flex items-start justify-between gap-2">
                <SectionTitle title="Saved quotes" detail="Passages you saved while reading." />
                {quotes.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllQuotes((current) => !current)}
                    className="shrink-0 text-xs font-semibold text-blue-300 transition hover:text-blue-200 hover:underline"
                  >
                    {showAllQuotes ? "Show less" : "Show all"}
                  </button>
                )}
              </div>
              {quotes.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.025] px-4 py-8 text-center">
                  <p className="text-sm text-slate-300">No saved quotes yet.</p>
                  <p className="mt-1 text-xs text-slate-500">Select a passage in the reader and choose “Save quote”.</p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {quotes.slice(0, showAllQuotes ? quotes.length : 6).map((quote) => (
                    <li key={quote.id} className="rounded-2xl border border-white/[0.08] bg-[#08162b]/70 p-4">
                      <blockquote className="border-l-2 border-blue-400 pl-3 font-serif leading-relaxed text-slate-200">
                        “{quote.quote_text}”
                      </blockquote>
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <p className="text-xs text-slate-500">
                          {quote.works ? `${quote.works.title} · ` : ""}
                          {new Date(quote.created_at).toLocaleDateString()}
                        </p>
                        <button
                          type="button"
                          onClick={() => void deleteQuote(quote.id)}
                          className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300"
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section
              id="impressions"
              className="scroll-mt-24 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6"
            >
              <div className="flex items-start justify-between gap-2">
                <SectionTitle title="Your impressions" detail="Reviews and thoughts you have shared." />
                {reviews.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllReviews((current) => !current)}
                    className="shrink-0 text-xs font-semibold text-blue-300 transition hover:text-blue-200 hover:underline"
                  >
                    {showAllReviews ? "Show less" : "Show all"}
                  </button>
                )}
              </div>
              {reviews.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.025] px-4 py-8 text-center">
                  <p className="text-sm text-slate-300">Your book reviews will appear here.</p>
                  <Link href="/search" className="mt-3 inline-flex text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
                    Find a book to review
                  </Link>
                </div>
              ) : (
                <ul className="space-y-3">
                  {reviews.slice(0, showAllReviews ? reviews.length : 5).map((review) => (
                    <li key={review.id} className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4">
                      <div className="flex items-center justify-between gap-3">
                        {review.works ? (
                          <Link
                            href={`/works/${review.works.id}`}
                            className="truncate text-sm font-semibold text-white transition hover:text-blue-200"
                          >
                            {review.works.title}
                          </Link>
                        ) : (
                          <span className="text-sm font-semibold text-white">Book review</span>
                        )}
                        <span className="shrink-0 text-sm font-semibold text-amber-300" aria-label={`${review.rating} out of 5 stars`}>
                          {"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}
                        </span>
                      </div>
                      <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-300">{review.body}</p>
                      <p className="mt-2 text-xs text-slate-500">{new Date(review.created_at).toLocaleDateString()}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
