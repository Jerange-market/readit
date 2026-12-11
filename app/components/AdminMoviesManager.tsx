"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../supabase";

type Movie = { id: string; title: string; release_year: number | null };
type Work = { id: string; title: string };

export default function AdminMoviesManager() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [works, setWorks] = useState<Work[]>([]);
  const [movieTitle, setMovieTitle] = useState("");
  const [releaseYear, setReleaseYear] = useState("");
  const [description, setDescription] = useState("");
  const [selectedMovieId, setSelectedMovieId] = useState("");
  const [selectedWorkId, setSelectedWorkId] = useState("");
  const [relationship, setRelationship] = useState("adaptation");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        setError(authError.message);
        setAuthorized(false);
        setLoading(false);
        return;
      }
      if (!authData.user) {
        setAuthorized(false);
        setLoading(false);
        return;
      }
      const { data: isModerator, error: roleError } = await supabase.rpc("is_readit_moderator");
      if (!active) return;
      if (roleError) {
        setError(roleError.message);
        setAuthorized(false);
        setLoading(false);
        return;
      }
      setAuthorized(Boolean(isModerator));
      if (!isModerator) {
        setLoading(false);
        return;
      }

      const [movieResult, workResult] = await Promise.all([
        supabase.from("movies").select("id, title, release_year").order("title"),
        supabase.from("works").select("id, title")
          .eq("status", "published").eq("visibility", "published").order("title"),
      ]);
      if (!active) return;
      if (movieResult.error || workResult.error) {
        setError(movieResult.error?.message ?? workResult.error?.message ?? "Could not load catalog records.");
      } else {
        setMovies((movieResult.data ?? []) as Movie[]);
        setWorks((workResult.data ?? []) as Work[]);
      }
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const createMovie = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    const parsedYear = releaseYear.trim() ? Number(releaseYear) : null;
    if (parsedYear !== null && (!Number.isInteger(parsedYear) || parsedYear < 1888 || parsedYear > 2200)) {
      setBusy(false);
      setError("Enter a valid release year.");
      return;
    }

    const { data, error: createError } = await supabase.from("movies")
      .insert({ title: movieTitle.trim(), release_year: parsedYear, description: description.trim() || null })
      .select("id, title, release_year")
      .single();
    setBusy(false);
    if (createError) {
      setError(createError.message);
      return;
    }
    const created = data as Movie;
    setMovies((current) => [...current, created].sort((a, b) => a.title.localeCompare(b.title)));
    setSelectedMovieId(created.id);
    setMovieTitle("");
    setReleaseYear("");
    setDescription("");
    setNotice(`Added “${created.title}”. Select it below to link it to a book.`);
  };

  const addLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedMovieId || !selectedWorkId) {
      setError("Choose both a movie and a published book.");
      return;
    }
    setError("");
    setNotice("");
    setBusy(true);
    const { error: linkError } = await supabase.from("movie_book_links").insert({
      movie_id: selectedMovieId,
      work_id: selectedWorkId,
      relationship,
    });
    setBusy(false);
    if (linkError) {
      setError(linkError.message);
      return;
    }
    const movie = movies.find((item) => item.id === selectedMovieId);
    const work = works.find((item) => item.id === selectedWorkId);
    setNotice(`Linked “${movie?.title ?? "movie"}” with “${work?.title ?? "book"}”.`);
  };

  if (loading) return <main className="mx-auto min-h-screen max-w-4xl p-8">Loading movie catalog...</main>;
  if (!authorized) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl p-8">
        <h1 className="text-3xl font-bold">Manage movie links</h1>
        {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
        {!error && <p className="mt-4 text-slate-600">Sign in with an assigned moderator account to access this page.</p>}
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-4xl bg-[#fffaf4] px-4 py-8 sm:px-8">
      <h1 className="text-3xl font-bold text-slate-900">Manage movie and book links</h1>
      <p className="mt-2 text-slate-600">Add a movie record, then connect it to a published book.</p>
      {error && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-5 rounded-lg bg-green-50 p-3 text-green-800">{notice}</p>}

      <form onSubmit={createMovie} className="mt-6 grid gap-4 rounded-2xl border bg-white p-5">
        <h2 className="text-xl font-bold">Add a movie</h2>
        <label className="grid gap-1 text-sm font-semibold">Movie title
          <input required maxLength={200} value={movieTitle} onChange={(event) => setMovieTitle(event.target.value)} className="rounded-lg border p-3 font-normal" />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Release year
          <input type="number" min="1888" max="2200" value={releaseYear} onChange={(event) => setReleaseYear(event.target.value)} className="rounded-lg border p-3 font-normal" />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Description
          <textarea maxLength={3000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} className="rounded-lg border p-3 font-normal" />
        </label>
        <button type="submit" disabled={busy} className="w-fit rounded-lg bg-blue-700 px-5 py-2 font-semibold text-white disabled:opacity-50">
          Add movie
        </button>
      </form>

      <form onSubmit={addLink} className="mt-6 grid gap-4 rounded-2xl border bg-white p-5">
        <h2 className="text-xl font-bold">Link a movie to a book</h2>
        <label className="grid gap-1 text-sm font-semibold">Movie
          <select required value={selectedMovieId} onChange={(event) => setSelectedMovieId(event.target.value)} className="rounded-lg border p-3 font-normal">
            <option value="">Choose a movie</option>
            {movies.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}{movie.release_year ? ` (${movie.release_year})` : ""}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Published book
          <select required value={selectedWorkId} onChange={(event) => setSelectedWorkId(event.target.value)} className="rounded-lg border p-3 font-normal">
            <option value="">Choose a book</option>
            {works.map((work) => <option key={work.id} value={work.id}>{work.title}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Relationship
          <select value={relationship} onChange={(event) => setRelationship(event.target.value)} className="rounded-lg border p-3 font-normal">
            <option value="adaptation">Movie adaptation</option>
            <option value="inspired_by">Inspired by</option>
            <option value="related">Related to</option>
          </select>
        </label>
        <button type="submit" disabled={busy || movies.length === 0 || works.length === 0}
          className="w-fit rounded-lg bg-blue-700 px-5 py-2 font-semibold text-white disabled:opacity-50">
          {busy ? "Saving..." : "Create link"}
        </button>
        {works.length === 0 && <p className="text-sm text-slate-600">There are no published books available to link yet.</p>}
      </form>
    </main>
  );
}
