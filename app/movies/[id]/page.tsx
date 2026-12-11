"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { supabase } from "../../supabase";

type MovieDetailData = {
  id: string;
  title: string;
  release_year: number | null;
  description: string | null;
  poster_url: string | null;
  movie_book_links: {
    relationship: string;
    works: { id: string; title: string; author_display: string | null } | null;
  }[];
};

function MovieDetailContent() {
  const params = useParams<{ id: string }>();
  const [movie, setMovie] = useState<MovieDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const loadMovie = async () => {
      const { data: movieRow, error: movieError } = await supabase
        .from("movies")
        .select("id, title, release_year, description, poster_url")
        .eq("id", params.id)
        .maybeSingle();
      if (!active) return;
      if (movieError) setError(movieError.message);
      else if (!movieRow) setError("This movie is unavailable.");
      else {
        const { data: linkRows, error: linksError } = await supabase
          .from("movie_book_links")
          .select("relationship, work_id")
          .eq("movie_id", params.id);
        if (!active) return;
        if (linksError) {
          setError(linksError.message);
        } else {
          const workIds = [...new Set((linkRows ?? []).map((link) => link.work_id))];
          const { data: workRows, error: worksError } = workIds.length
            ? await supabase.from("works").select("id, title, author_display").in("id", workIds)
            : { data: [], error: null };
          if (!active) return;
          if (worksError) {
            setError(worksError.message);
          } else {
            const workById = new Map((workRows ?? []).map((work) => [work.id, work]));
            setMovie({
              ...movieRow,
              movie_book_links: (linkRows ?? []).map((link) => ({
                relationship: link.relationship,
                works: workById.get(link.work_id) ?? null,
              })),
            } as MovieDetailData);
          }
        }
      }
      setLoading(false);
    };
    void loadMovie();
    return () => {
      active = false;
    };
  }, [params.id]);

  if (loading) return <main className="mx-auto min-h-screen max-w-4xl p-8">Loading movie...</main>;
  if (!movie) return <main className="mx-auto min-h-screen max-w-4xl p-8"><p role="alert" className="text-red-700">{error}</p></main>;

  const linkedBooks = movie.movie_book_links
    .filter((link) => link.works)
    .map((link) => ({ ...link, work: link.works! }));

  return (
    <main className="mx-auto min-h-screen max-w-4xl bg-[#fffaf4] px-4 py-8 sm:px-8">
      <Link href="/entertainment" className="text-blue-700 hover:underline">← Back to movies</Link>
      <header className="mt-6 rounded-2xl border border-orange-100 bg-white p-6">
        <h1 className="text-3xl font-bold text-slate-900">{movie.title}</h1>
        {movie.release_year && <p className="mt-1 text-slate-600">{movie.release_year}</p>}
        {movie.description && <p className="mt-4 whitespace-pre-wrap text-slate-700">{movie.description}</p>}
      </header>

      <section className="mt-8">
        <h2 className="mb-4 text-2xl font-bold text-slate-900">Related books</h2>
        {linkedBooks.length === 0 ? (
          <p className="rounded-xl bg-white p-5 text-slate-600">No published book has been linked to this movie yet.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {linkedBooks.map(({ relationship, work }) => (
              <li key={`${work.id}-${relationship}`} className="rounded-xl border border-orange-100 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">{relationship.replaceAll("_", " ")}</p>
                <h3 className="mt-2 text-xl font-bold">{work.title}</h3>
                {work.author_display && <p className="mt-1 text-slate-600">By {work.author_display}</p>}
                <Link href={`/works/${work.id}`} className="mt-4 inline-block rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800">
                  Read book
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

export default function MovieDetailPage() {
  return (
    <Suspense fallback={<main className="mx-auto min-h-screen max-w-4xl p-8">Loading movie...</main>}>
      <MovieDetailContent />
    </Suspense>
  );
}
