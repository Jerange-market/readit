import Link from "next/link";
import Image from "next/image";
import { Suspense } from "react";
import DemoBookGrid from "../components/DemoBookGrid";
import { demoBooks } from "../demoBooks";
import { supabase } from "../supabase";

type Novel = {
  id: string;
  title: string;
  author_display: string | null;
  description: string | null;
  cover_url: string | null;
};

async function NovelsContent() {
  const sampleBooks = process.env.NODE_ENV === "development"
    ? demoBooks.filter((book) => book.section === "novels")
    : [];
  const { data: books, error } = await supabase
    .from("works")
    .select("id, title, author_display, description, cover_url")
    .eq("section", "novels")
    .eq("status", "published")
    .eq("visibility", "published")
    .order("title");

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-8">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="mb-2 text-4xl font-bold">Novels</h1>
          <p className="text-lg text-gray-600">Discover books and original community submissions.</p>
        </div>
        <Link href="/upload" className="rounded-lg bg-gray-900 px-6 py-3 font-medium text-white transition hover:bg-gray-800">
          + Submit a book
        </Link>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">Error loading books: {error.message}</p>
      ) : books?.length ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3">
          {(books as Novel[]).map((book) => (
            <article key={book.id} className="flex flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition hover:shadow-md">
              <div className="relative flex h-48 items-center justify-center overflow-hidden bg-green-100 p-4 text-center text-2xl font-bold text-green-700">
                {book.cover_url ? (
                  <Image src={book.cover_url} alt={`Cover of ${book.title}`} fill unoptimized className="object-cover" />
                ) : (
                  book.title
                )}
              </div>
              <div className="flex flex-grow flex-col p-5">
                <h2 className="mb-1 text-xl font-bold">{book.title}</h2>
                <p className="mb-3 text-sm text-gray-500">{book.author_display ? `By ${book.author_display}` : "Author not listed"}</p>
                {book.description && <p className="mb-4 line-clamp-3 text-sm text-gray-600">{book.description}</p>}
                <Link href={`/works/${book.id}`} className="mt-auto block w-full rounded-lg bg-green-700 py-2 text-center font-medium text-white transition hover:bg-green-800">
                  Read book
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="rounded-xl bg-white p-5 text-gray-600">No published novels are available yet.</p>
      )}
      <DemoBookGrid title="Sample novels" books={sampleBooks} />
    </main>
  );
}

export default function NovelsPage() {
  return (
    <Suspense fallback={<main className="mx-auto min-h-screen max-w-6xl p-8">Loading books...</main>}>
      <NovelsContent />
    </Suspense>
  );
}
