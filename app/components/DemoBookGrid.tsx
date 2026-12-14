import Link from "next/link";
import type { DemoBook } from "../demoBooks";

type DemoBookGridProps = {
  title: string;
  books: DemoBook[];
};

export default function DemoBookGrid({ title, books }: DemoBookGridProps) {
  if (books.length === 0) return null;

  return (
    <section className="mt-10">
      <div className="mb-4">
        <h2 className="text-2xl font-bold text-slate-900">{title}</h2>
        <p className="mt-1 text-sm text-slate-500">Development samples for trying book details and the reader.</p>
      </div>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {books.map((book) => (
          <li key={book.id} className="rounded-xl border border-stone-200 bg-white p-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <Link href={`/works/${book.id}`} aria-label={`View ${book.title}`}>
              <div
                className="relative flex aspect-[2/3] flex-col justify-between overflow-hidden rounded-lg p-3 text-white shadow-sm"
                style={{ backgroundImage: book.cover_gradient }}
              >
                <span className="text-[9px] font-semibold uppercase tracking-[0.2em] opacity-80">Sample book</span>
                <div>
                  <p className="font-serif text-base font-bold leading-tight sm:text-lg">{book.title}</p>
                  <p className="mt-2 text-[10px] font-medium uppercase tracking-wide opacity-85">{book.author_display}</p>
                </div>
              </div>
            </Link>
            <h3 className="mt-3 line-clamp-2 min-h-10 text-sm font-bold text-slate-900">
              <Link href={`/works/${book.id}`} className="hover:text-blue-800">{book.title}</Link>
            </h3>
            <p className="mt-1 truncate text-xs text-slate-500">{book.author_display}</p>
            <p className="mt-2 text-xs font-medium text-rose-700">♥ {book.like_count} sample likes</p>
            <Link href={`/works/${book.id}`} className="mt-3 block rounded-lg bg-blue-700 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-blue-800">
              View book
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
