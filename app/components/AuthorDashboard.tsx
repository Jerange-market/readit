"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../supabase";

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
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const loadDashboard = async () => {
      setLoading(true);
      setError("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        setError(authError.message);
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
        setError(loadError.message);
        setLoading(false);
        return;
      }
      if (!profileResult.data) {
        setError("Your profile could not be found. Try signing out and back in.");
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
    return <main className="min-h-screen bg-slate-50 p-8 text-center text-slate-600">Loading your author dashboard...</main>;
  }

  if (!userId) {
    return (
      <main className="grid min-h-[70vh] place-items-center bg-slate-50 px-4">
        <section className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-bold text-slate-900">Your author dashboard</h1>
          <p className="mt-3 text-slate-600">Sign in to see your published books, ratings, likes, and followers.</p>
          {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
          <Link href="/login" className="mt-6 inline-flex rounded-lg bg-orange-600 px-5 py-3 font-semibold text-white hover:bg-orange-700">
            Log in
          </Link>
        </section>
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto min-h-screen max-w-5xl bg-slate-50 px-4 py-10 sm:px-6">
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>
      </main>
    );
  }

  const totalRatings = books.reduce((total, book) => total + Number(book.rating_count || 0), 0);
  const totalLikes = books.reduce((total, book) => total + Number(book.like_count || 0), 0);
  const weightedRating = totalRatings
    ? books.reduce((total, book) => total + Number(book.rating_avg || 0) * Number(book.rating_count || 0), 0) / totalRatings
    : 0;
  const displayName = profile?.display_name?.trim() || profile?.username || "Author";
  const metrics = [
    { label: "Published books", value: books.length.toLocaleString() },
    { label: "Average rating", value: totalRatings ? `${weightedRating.toFixed(1)} / 5` : "—" },
    { label: "Total ratings", value: totalRatings.toLocaleString() },
    { label: "Likes", value: totalLikes.toLocaleString() },
    { label: "Followers", value: followers.toLocaleString() },
    { label: "Following", value: following.toLocaleString() },
  ];

  const beginEditing = (book: UploadedBook) => {
    setError("");
    setNotice("");
    setEditingBookId(book.id);
    setEditTitle(book.title);
    setEditAuthor(book.author_display ?? "");
    setEditDescription(book.description ?? "");
  };

  const saveBook = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingBookId) return;
    setSavingBook(true);
    setError("");
    setNotice("");
    const { error: saveError } = await supabase.rpc("update_my_published_work", {
      p_work_id: editingBookId,
      p_title: editTitle.trim(),
      p_author_display: editAuthor.trim(),
      p_description: editDescription.trim(),
    });
    setSavingBook(false);
    if (saveError) {
      setError(saveError.message);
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
    setNotice("Book details updated.");
  };

  const withdrawBook = async (book: UploadedBook) => {
    if (!window.confirm(`Withdraw “${book.title}” from public reading? The book will not be deleted.`)) return;
    setWithdrawingBookId(book.id);
    setError("");
    setNotice("");
    const { error: withdrawError } = await supabase.rpc("withdraw_my_published_work", {
      p_work_id: book.id,
    });
    setWithdrawingBookId(null);
    if (withdrawError) {
      setError(withdrawError.message);
      return;
    }
    setBooks((current) => current.filter((item) => item.id !== book.id));
    if (editingBookId === book.id) setEditingBookId(null);
    setNotice(`“${book.title}” is no longer public. It was not deleted.`);
  };

  return (
    <main className="min-h-screen bg-[#f5f6f8] px-4 py-7 text-slate-900 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-700">Creator space</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{displayName}&apos;s dashboard</h1>
            <p className="mt-1 text-sm text-slate-500">@{profile?.username}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/me" className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
              My Library
            </Link>
            {profile?.username && (
              <Link href={`/u/${encodeURIComponent(profile.username)}`} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
                Public profile
              </Link>
            )}
            <Link href="/upload" className="rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700">
              Upload a book
            </Link>
            <Link href="/upload#submissions" className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
              Manage submissions
            </Link>
          </div>
        </header>

        <section aria-label="Author statistics" className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {metrics.map((metric) => (
            <article key={metric.label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm font-medium text-slate-500">{metric.label}</p>
              <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{metric.value}</p>
            </article>
          ))}
        </section>

        {error && <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}

        <section aria-labelledby="uploaded-books-heading" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="uploaded-books-heading" className="text-xl font-bold sm:text-2xl">Your published books</h2>
              <p className="mt-1 text-sm text-slate-500">Each book shows its current rating, number of ratings, and likes.</p>
            </div>
            <span className="rounded-full bg-orange-50 px-3 py-1 text-sm font-semibold text-orange-800">
              {books.length} {books.length === 1 ? "book" : "books"}
            </span>
          </div>

          {books.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
              <h3 className="text-lg font-semibold">Your first book starts here</h3>
              <p className="mt-2 text-sm text-slate-600">Once a book is published, its reader ratings and likes will appear on this dashboard.</p>
              <Link href="/upload" className="mt-5 inline-flex rounded-lg bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700">
                Upload a book
              </Link>
            </div>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {books.map((book) => (
                <li key={book.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <Link href={`/works/${book.id}`} className="group flex gap-4 p-4 transition hover:bg-slate-50">
                    <div className="relative h-32 w-24 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-amber-100 via-orange-100 to-rose-200">
                      {book.cover_url ? (
                        <Image src={book.cover_url} alt={`Cover of ${book.title}`} fill unoptimized sizes="96px" className="object-cover" />
                      ) : (
                        <span className="absolute inset-0 flex items-center justify-center p-2 text-center font-serif text-sm font-bold text-slate-800">
                          {book.title}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      {book.section && <p className="text-[11px] font-bold uppercase tracking-wide text-orange-700">{book.section}</p>}
                      <h3 className="mt-1 line-clamp-2 font-bold leading-snug text-slate-900 group-hover:text-orange-700">{book.title}</h3>
                      <p className="mt-3 flex items-center gap-1 text-sm font-semibold text-amber-700">
                        <span aria-hidden="true">★</span>
                        {Number(book.rating_avg || 0).toFixed(1)}
                        <span className="font-normal text-slate-500">({Number(book.rating_count || 0)} ratings)</span>
                      </p>
                      <p className="mt-1 text-sm text-slate-500">{Number(book.like_count || 0).toLocaleString()} likes</p>
                    </div>
                  </Link>
                  {editingBookId === book.id ? (
                    <form onSubmit={saveBook} className="grid gap-3 border-t border-slate-200 p-4">
                      <label className="grid gap-1 text-sm font-medium">
                        Book title
                        <input required maxLength={200} value={editTitle} onChange={(event) => setEditTitle(event.target.value)}
                          className="rounded-lg border border-slate-300 p-2" />
                      </label>
                      <label className="grid gap-1 text-sm font-medium">
                        Author name
                        <input maxLength={120} value={editAuthor} onChange={(event) => setEditAuthor(event.target.value)}
                          className="rounded-lg border border-slate-300 p-2" />
                      </label>
                      <label className="grid gap-1 text-sm font-medium">
                        Description
                        <textarea maxLength={3000} rows={3} value={editDescription} onChange={(event) => setEditDescription(event.target.value)}
                          className="rounded-lg border border-slate-300 p-2" />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button type="submit" disabled={savingBook}
                          className="rounded-lg bg-orange-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                          {savingBook ? "Saving..." : "Save changes"}
                        </button>
                        <button type="button" onClick={() => setEditingBookId(null)} disabled={savingBook}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap gap-2 border-t border-slate-200 p-4">
                      <button type="button" onClick={() => beginEditing(book)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                        Edit book details
                      </button>
                      <button type="button" onClick={() => void withdrawBook(book)}
                        disabled={withdrawingBookId === book.id}
                        className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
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
