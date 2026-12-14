import Link from "next/link";
import { Suspense } from "react";
import DemoBookGrid from "../components/DemoBookGrid";
import { demoBooks } from "../demoBooks";
import { supabase } from "../supabase";

type MovieEntry = {
  id: string;
  title: string;
  release_year: number | null;
  description: string | null;
  movie_book_links: {
    relationship: string;
    work_id: string;
    work: { id: string; title: string } | null;
  }[];
};

async function EntertainmentContent() {
  const sampleBooks = process.env.NODE_ENV === "development"
    ? demoBooks.filter((book) => book.section === "entertainment")
    : [];
  const { data: movieRows, error: moviesError } = await supabase
    .from("movies")
    .select("id, title, release_year, description")
    .order("title");
  let movies: MovieEntry[] = [];
  let error = moviesError;

  if (!error && movieRows?.length) {
    const { data: linkRows, error: linksError } = await supabase
      .from("movie_book_links")
      .select("movie_id, work_id, relationship")
      .in("movie_id", movieRows.map((movie) => movie.id));
    error = linksError;
    if (!error) {
      const workIds = [...new Set((linkRows ?? []).map((link) => link.work_id))];
      const { data: workRows, error: worksError } = workIds.length
        ? await supabase.from("works").select("id, title").in("id", workIds)
        : { data: [], error: null };
      error = worksError;
      if (!error) {
        const workById = new Map((workRows ?? []).map((work) => [work.id, work]));
        const linksByMovie = new Map<string, MovieEntry["movie_book_links"]>();
        for (const link of linkRows ?? []) {
          const movieLinks = linksByMovie.get(link.movie_id) ?? [];
          movieLinks.push({
            relationship: link.relationship,
            work_id: link.work_id,
            work: workById.get(link.work_id) ?? null,
          });
          linksByMovie.set(link.movie_id, movieLinks);
        }
        movies = movieRows.map((movie) => ({
          ...movie,
          movie_book_links: linksByMovie.get(movie.id) ?? [],
        }));
      }
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-8">
      <div className="mb-10">
        <h1 className="mb-2 text-4xl font-bold">Movies and their books</h1>
        <p className="text-lg text-gray-600">Explore movies and open the published books linked to them.</p>
      </div>
      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">Error loading movies: {error.message}</p>
      ) : movies?.length ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3">
          {(movies as MovieEntry[]).map((movie) => {
            const linkedBooks = movie.movie_book_links.flatMap((link) =>
              link.work ? [{ relationship: link.relationship, work: link.work }] : []);
            return (
              <article key={movie.id} className="flex flex-col rounded-xl border bg-white p-5 shadow-sm">
                <h2 className="text-xl font-bold">{movie.title}</h2>
                {movie.release_year && <p className="mt-1 text-sm text-gray-500">{movie.release_year}</p>}
                {movie.description && <p className="mt-3 line-clamp-3 text-sm text-gray-600">{movie.description}</p>}
                <Link href={`/movies/${movie.id}`} className="mt-4 font-semibold text-blue-700 hover:underline">
                  Movie details
                </Link>
                {linkedBooks.length ? (
                  <ul className="mt-4 space-y-2 border-t pt-4">
                    {linkedBooks.map((link) => (
                      <li key={`${link.work.id}-${link.relationship}`}>
                        <Link href={`/works/${link.work.id}`} className="text-sm font-medium text-green-700 hover:underline">
                          Read: {link.work.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 border-t pt-4 text-sm text-gray-500">No published book linked yet.</p>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl bg-white p-5 text-gray-600">No movies have been added to the catalog yet.</p>
      )}
      <DemoBookGrid title="Sample entertainment books" books={sampleBooks} />
    </main>
  );
}

export default function EntertainmentPage() {
  return (
    <Suspense fallback={<main className="mx-auto min-h-screen max-w-6xl p-8">Loading movies...</main>}>
      <EntertainmentContent />
    </Suspense>
  );
}
