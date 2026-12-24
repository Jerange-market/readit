"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../supabase";
import { showErrorToast, showToast } from "../lib/toast";

type UploadedBook = {
  id: string;
  title: string;
  author_display: string | null;
  description: string | null;
  section: string | null;
  cover_url: string | null;
  rating_avg: number | string;
  rating_count: number;
  like_count: number;
};

type DashboardProfile = {
  username: string;
  display_name: string | null;
};

type MetricIconName = "book" | "star" | "ratings" | "heart" | "followers" | "following";

function MetricIcon({ name }: { name: MetricIconName }) {
  const common = {
    "aria-hidden": true,
    viewBox: "0 0 24 24",
    className: "h-5 w-5",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (name === "book") {
    return (
      <svg {...common}>
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
        <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
      </svg>
    );
  }
  if (name === "star") {
    return (
      <svg {...common}>
        <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" />
      </svg>
    );
  }
  if (name === "ratings") {
    return (
      <svg {...common}>
        <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
        <path d="M17 5h2a2 2 0 0 1 0 4h-2M7 5H5a2 2 0 0 0 0 4h2" />
      </svg>
    );
  }
  if (name === "heart") {
    return (
      <svg {...common}>
        <path d="M20.8 5.8a5.2 5.2 0 0 0-7.4 0L12 7.2l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 22l8.8-8.8a5.2 5.2 0 0 0 0-7.4Z" />
      </svg>
    );
  }
  if (name === "followers") {
    return (
      <svg {...common}>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M19 8v6M22 11h-6" />
    </svg>
  );
}

export default function AuthorDashboard() {
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<DashboardProfile | null>(null);
  const [books, setBooks] = useState<UploadedBook[]>([]);
  const [followers, setFollowers] = useState(0);
  const [following, setFollowing] = useState(0);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editAuthor, setEditAuthor] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [savingBook, setSavingBook] = useState(false);
  const [withdrawingBookId, setWithdrawingBookId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const loadDashboard = async () => {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        showErrorToast(authError.message, "Could not check your sign-in state.");
        setLoading(false);
        return;
      }
      if (!authData.user) {
        setLoading(false);
        return;
      }

      const currentUserId = authData.user.id;
      setUserId(currentUserId);

      const [profileResult, booksResult, followersResult, followingResult] = await Promise.all([
        supabase.from("profiles").select("username, display_name")
          .eq("user_id", currentUserId).maybeSingle(),
        supabase.from("works")
          .select("id, title, author_display, description, section, cover_url, rating_avg, rating_count, like_count")
          .eq("uploaded_by", currentUserId).eq("status", "published").eq("visibility", "published")
          .order("title"),
        supabase.from("follows").select("id", { count: "exact", head: true })
          .eq("following_id", currentUserId),
        supabase.from("follows").select("id", { count: "exact", head: true })
          .eq("follower_id", currentUserId),
      ]);

      if (!active) return;
      const loadError = profileResult.error || booksResult.error || followersResult.error || followingResult.error;
      if (loadError) {
        showErrorToast(loadError.message, "Could not load your author dashboard.");
        setLoading(false);
        return;
      }
      if (!profileResult.data) {
        showErrorToast("Your profile could not be found. Try signing out and back in.");
        setLoading(false);
        return;
      }

      setProfile(profileResult.data as DashboardProfile);
      setBooks((booksResult.data ?? []) as UploadedBook[]);
      setFollowers(followersResult.count ?? 0);
      setFollowing(followingResult.count ?? 0);
      setLoading(false);
    };

    void loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <main className="mx-auto min-h-screen max-w-7xl px-4 py-10 text-slate-100 sm:px-6">
        <p className="mb-4 text-xs font-bold uppercase tracking-[0.18em] text-orange-300">Creator space</p>
        <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 text-slate-300 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)]">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-orange-400/30 border-t-orange-400" aria-hidden="true" />
          Loading your author dashboard...
        </div>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="grid min-h-[75vh] place-items-center px-4 py-12 text-slate-100">
        <section className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0b1b32]/80 p-8 text-center shadow-[0_32px_80px_-36px_rgba(2,8,23,0.95)] backdrop-blur">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-orange-400/20 bg-orange-500/10 text-orange-300">
            <MetricIcon name="book" />
          </span>
          <h1 className="mt-5 text-2xl font-black tracking-tight text-white">Your author dashboard</h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">Sign in to see your published books, ratings, likes, and followers.</p>
          <Link
            href="/login"
            className="mt-6 inline-flex rounded-xl bg-orange-600 px-5 py-3 text-sm font-semibold text-white shadow-[0_18px_40px_-18px_rgba(249,115,22,0.9)] transition hover:bg-orange-500"
          >
            Log in
          </Link>
        </section>
      </main>
    );
  }

  if (!profile) {
    return (
      <main className="mx-auto min-h-screen max-w-5xl px-4 py-10 text-slate-100 sm:px-6">
        <section className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-8 text-center shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)]">
          <h1 className="text-2xl font-black tracking-tight text-white">Author dashboard unavailable</h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">We could not load your dashboard right now. Please try again.</p>
        </section>
      </main>
    );
  }

  const totalRatings = books.reduce((total, book) => total + Number(book.rating_count || 0), 0);
  const totalLikes = books.reduce((total, book) => total + Number(book.like_count || 0), 0);
  const weightedRating = totalRatings
    ? books.reduce((total, book) => total + Number(book.rating_avg || 0) * Number(book.rating_count || 0), 0) / totalRatings
    : 0;
  const displayName = profile?.display_name?.trim() || profile?.username || "Author";
  const metrics: Array<{
    label: string;
    value: string;
    icon: MetricIconName;
    iconClass: string;
    hint: string;
  }> = [
    { label: "Published books", value: books.length.toLocaleString(), icon: "book", iconClass: "border-blue-400/20 bg-blue-500/10 text-blue-300", hint: "Live in the ReadIt library" },
    { label: "Average rating", value: totalRatings ? `${weightedRating.toFixed(1)} / 5` : "—", icon: "star", iconClass: "border-amber-400/20 bg-amber-400/10 text-amber-300", hint: "Weighted across all ratings" },
    { label: "Total ratings", value: totalRatings.toLocaleString(), icon: "ratings", iconClass: "border-orange-400/20 bg-orange-500/10 text-orange-300", hint: "Readers who shared a score" },
    { label: "Likes", value: totalLikes.toLocaleString(), icon: "heart", iconClass: "border-rose-400/20 bg-rose-500/10 text-rose-300", hint: "Hearts from your readers" },
    { label: "Followers", value: followers.toLocaleString(), icon: "followers", iconClass: "border-cyan-400/20 bg-cyan-500/10 text-cyan-300", hint: "Readers following your work" },
    { label: "Following", value: following.toLocaleString(), icon: "following", iconClass: "border-emerald-400/20 bg-emerald-500/10 text-emerald-300", hint: "Creators you follow" },
  ];

  const beginEditing = (book: UploadedBook) => {
    setEditingBookId(book.id);
    setEditTitle(book.title);
    setEditAuthor(book.author_display ?? "");
    setEditDescription(book.description ?? "");
  };

  const saveBook = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingBookId) return;
    setSavingBook(true);
    const { error: saveError } = await supabase.rpc("update_my_published_work", {
      p_work_id: editingBookId,
      p_title: editTitle.trim(),
      p_author_display: editAuthor.trim(),
      p_description: editDescription.trim(),
    });
    setSavingBook(false);
    if (saveError) {
      const normalizedError = saveError.message.toLowerCase();
      showErrorToast(
        normalizedError.includes("verify your email") || normalizedError.includes("not eligible")
          ? "Your account must be active to edit a published book."
          : saveError.message,
        "Could not update this book.",
      );
      return;
    }

    setBooks((current) => current.map((book) => book.id === editingBookId
      ? {
          ...book,
          title: editTitle.trim(),
          author_display: editAuthor.trim() || null,
          description: editDescription.trim() || null,
        }
      : book));
    setEditingBookId(null);
    showToast("Book details updated.");
  };

  const withdrawBook = async (book: UploadedBook) => {
    if (!window.confirm(`Withdraw “${book.title}” from public reading? The book will not be deleted.`)) return;
    setWithdrawingBookId(book.id);
    const { error: withdrawError } = await supabase.rpc("withdraw_my_published_work", {
      p_work_id: book.id,
    });
    setWithdrawingBookId(null);
    if (withdrawError) {
      const normalizedError = withdrawError.message.toLowerCase();
      showErrorToast(
        normalizedError.includes("verify your email") || normalizedError.includes("not eligible")
          ? "Your account must be active to withdraw a published book."
          : withdrawError.message,
        "Could not withdraw this book.",
      );
      return;
    }
    setBooks((current) => current.filter((item) => item.id !== book.id));
    if (editingBookId === book.id) setEditingBookId(null);
    showToast(`“${book.title}” is no longer public. It was not deleted.`);
  };

  return (
    <main className="min-h-screen px-4 py-7 text-slate-100 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-7xl">
        <header className="relative mb-7 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#0d2240]/95 via-[#0b1b32]/95 to-[#091729]/90 p-5 shadow-[0_30px_80px_-40px_rgba(2,8,23,0.95)] sm:p-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-orange-500/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-blue-600/15 blur-3xl"
          />
          <div className="relative">
            <div>
              <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-orange-300">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" />
                </svg>
                Creator space
              </p>
              <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-4xl">
                {displayName}&apos;s dashboard
              </h1>
              <p className="mt-2 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.035] px-3 py-1 text-xs font-medium text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                @{profile?.username}
              </p>
            </div>
          </div>
        </header>

        <section aria-label="Author statistics" className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {metrics.map((metric) => (
            <article
              key={metric.label}
              className="group rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_24px_60px_-38px_rgba(2,8,23,0.95)] backdrop-blur transition hover:-translate-y-0.5 hover:border-white/20 hover:bg-[#0d2140]/85"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-400">{metric.label}</p>
                  <p className="mt-2 text-3xl font-black tracking-tight text-white">{metric.value}</p>
                </div>
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${metric.iconClass}`}>
                  <MetricIcon name={metric.icon} />
                </span>
              </div>
              <p className="mt-3 text-xs text-slate-500">{metric.hint}</p>
            </article>
          ))}
        </section>

        <section
          aria-labelledby="uploaded-books-heading"
          className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur sm:p-7"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="uploaded-books-heading" className="text-xl font-black tracking-tight text-white sm:text-2xl">
                Your published books
              </h2>
              <p className="mt-1 text-sm text-slate-400">Each book shows its current rating, number of ratings, and likes.</p>
            </div>
            <span className="rounded-full border border-orange-400/20 bg-orange-500/10 px-3 py-1 text-sm font-semibold text-orange-200">
              {books.length} {books.length === 1 ? "book" : "books"}
            </span>
          </div>

          {books.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-orange-300/25 bg-white/[0.025] px-5 py-12 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-orange-400/20 bg-orange-500/10 text-orange-300">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 16V5m0 0L8 9m4-4 4 4M5 19h14" />
                </svg>
              </span>
              <h3 className="mt-4 text-lg font-bold text-white">Your first book starts here</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">
                Once a book is published, its reader ratings and likes will appear on this dashboard.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <Link
                  href="/upload"
                  className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_16px_38px_-16px_rgba(249,115,22,0.95)] transition hover:bg-orange-500"
                >
                  Upload a book
                </Link>
                <Link
                  href="/studio"
                  className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/25 bg-cyan-400/10 px-5 py-2.5 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/20"
                >
                  Write in Studio
                </Link>
              </div>
            </div>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {books.map((book) => (
                <li key={book.id} className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b1b32]/60 transition hover:border-white/20">
                  <Link href={`/works/${book.id}`} className="group flex gap-4 p-4 transition hover:bg-white/[0.03]">
                    <div className="relative h-32 w-24 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 ring-1 ring-white/10">
                      {book.cover_url ? (
                        <Image src={book.cover_url} alt={`Cover of ${book.title}`} fill unoptimized sizes="96px" className="object-cover" />
                      ) : (
                        <span className="absolute inset-0 flex items-center justify-center p-2 text-center font-serif text-sm font-bold leading-snug text-white/90">
                          {book.title}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      {book.section && <p className="text-[11px] font-bold uppercase tracking-wide text-orange-300">{book.section}</p>}
                      <h3 className="mt-1 line-clamp-2 font-bold leading-snug text-white transition group-hover:text-blue-200">{book.title}</h3>
                      <p className="mt-3 flex items-center gap-1 text-sm font-semibold text-amber-300">
                        <span aria-hidden="true">★</span>
                        {Number(book.rating_avg || 0).toFixed(1)}
                        <span className="font-normal text-slate-500">({Number(book.rating_count || 0)} ratings)</span>
                      </p>
                      <p className="mt-1 text-sm text-slate-400">{Number(book.like_count || 0).toLocaleString()} likes</p>
                    </div>
                  </Link>
                  {editingBookId === book.id ? (
                    <form onSubmit={saveBook} className="grid gap-3 border-t border-white/[0.08] bg-white/[0.02] p-4">
                      <label className="grid gap-1.5 text-sm font-medium text-slate-200">
                        Book title
                        <input
                          required
                          maxLength={200}
                          value={editTitle}
                          onChange={(event) => setEditTitle(event.target.value)}
                          className="rounded-xl border border-white/10 bg-[#08162b] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-orange-400/60 focus:outline-none focus:ring-4 focus:ring-orange-500/15"
                        />
                      </label>
                      <label className="grid gap-1.5 text-sm font-medium text-slate-200">
                        Author name
                        <input
                          maxLength={120}
                          value={editAuthor}
                          onChange={(event) => setEditAuthor(event.target.value)}
                          className="rounded-xl border border-white/10 bg-[#08162b] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-orange-400/60 focus:outline-none focus:ring-4 focus:ring-orange-500/15"
                        />
                      </label>
                      <label className="grid gap-1.5 text-sm font-medium text-slate-200">
                        Description
                        <textarea
                          maxLength={3000}
                          rows={3}
                          value={editDescription}
                          onChange={(event) => setEditDescription(event.target.value)}
                          className="rounded-xl border border-white/10 bg-[#08162b] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-orange-400/60 focus:outline-none focus:ring-4 focus:ring-orange-500/15"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          disabled={savingBook}
                          className="rounded-xl bg-orange-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-orange-500 disabled:opacity-50"
                        >
                          {savingBook ? "Saving..." : "Save changes"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingBookId(null)}
                          disabled={savingBook}
                          className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap gap-2 border-t border-white/[0.08] p-4">
                      <button
                        type="button"
                        onClick={() => beginEditing(book)}
                        className="rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
                      >
                        Edit book details
                      </button>
                      <button
                        type="button"
                        onClick={() => void withdrawBook(book)}
                        disabled={withdrawingBookId === book.id}
                        className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                      >
                        {withdrawingBookId === book.id ? "Withdrawing..." : "Withdraw from public"}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
