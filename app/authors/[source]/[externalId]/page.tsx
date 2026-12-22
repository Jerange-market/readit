"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import type { ExternalAuthorDetail, ExternalAuthorWork } from "../../../lib/bookCatalogTypes";
import { showErrorToast } from "../../../lib/toast";

function AuthorPageContent() {
  const params = useParams<{ source: string; externalId: string }>();
  const [author, setAuthor] = useState<ExternalAuthorDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(
          `/api/authors/${encodeURIComponent(params.source)}/${encodeURIComponent(params.externalId)}`,
          { headers: { Accept: "application/json" } },
        );
        const payload = await response.json().catch(() => ({})) as {
          author?: ExternalAuthorDetail;
          error?: string;
        };
        if (!response.ok || !payload.author) {
          throw new Error(payload.error || "Could not load this author.");
        }
        if (active) setAuthor(payload.author);
      } catch (loadError) {
        if (active) {
          const message = loadError instanceof Error ? loadError.message : "Could not load this author.";
          setError(message);
          showErrorToast(message, "Could not load this author.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [params.source, params.externalId]);

  if (loading) {
    return (
      <main className="mx-auto min-h-screen max-w-5xl px-4 py-10 text-slate-100 sm:px-8">
        <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 text-slate-300">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-400" aria-hidden="true" />
          Loading author...
        </div>
      </main>
    );
  }

  if (error || !author) {
    return (
      <main className="mx-auto min-h-screen max-w-5xl px-4 py-10 text-slate-100 sm:px-8">
        <p className="text-sm leading-7 text-slate-300">
          {error || "This author could not be found."}
        </p>
        <Link href="/search?tab=authors" className="mt-5 inline-flex rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500">
          Back to author search
        </Link>
      </main>
    );
  }

  const initials = author.name.trim().charAt(0).toUpperCase() || "?";

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 text-slate-100 sm:px-8 sm:py-10">
      <Link href="/search?tab=authors" className="text-sm font-semibold text-blue-300 transition hover:text-blue-200">
        ← Back to search
      </Link>

      <section className="mt-5 rounded-3xl border border-white/10 bg-[#0b1b32]/80 p-6 shadow-[0_32px_80px_-48px_rgba(2,8,23,0.95)] backdrop-blur sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <div className="relative flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-3xl bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 text-4xl font-black text-white ring-1 ring-white/15">
            <span>{initials}</span>
            {author.photo_url && (
              <Image
                src={author.photo_url}
                alt={`Portrait of ${author.name}`}
                fill
                unoptimized
                sizes="112px"
                className="object-cover"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-300">
              Author profile
            </p>
            <h1 className="mt-1 text-3xl font-black tracking-tight text-white">{author.name}</h1>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-400">
              <span>{author.source_label}</span>
              {author.birth_date && <span>Born {author.birth_date}</span>}
              {author.death_date && <span>Died {author.death_date}</span>}
            </div>
            {author.bio && (
              <p className="mt-4 max-w-3xl whitespace-pre-line leading-7 text-slate-300">
                {author.bio}
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              {author.external_url && (
                <a
                  href={author.external_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
                >
                  Open Library record
                </a>
              )}
              {author.website && (
                <a
                  href={author.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-blue-400/25 bg-blue-500/10 px-4 py-2.5 text-sm font-semibold text-blue-200 transition hover:bg-blue-500/15"
                >
                  Official website
                </a>
              )}
              {author.wikidata_url && (
                <a
                  href={author.wikidata_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
                >
                  Wikidata
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="author-books-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="author-books-heading" className="text-2xl font-bold tracking-tight text-white">
              Books by {author.name}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {author.works.length} book{author.works.length === 1 ? "" : "s"} found in the global catalog
            </p>
          </div>
          <Link
            href={`/search?tab=books&q=${encodeURIComponent(author.name)}`}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
          >
            Search ReadIt
          </Link>
        </div>

        {author.works.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
            No books were returned for this author yet.
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {author.works.map((work: ExternalAuthorWork) => (
              <li key={`${work.source}:${work.external_id ?? work.title}`} className="flex gap-4 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-4 backdrop-blur">
                <div className="relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 ring-1 ring-white/10">
                  <div className="absolute inset-0 flex items-center justify-center p-1.5 text-center font-serif text-[10px] font-bold leading-tight text-white/90">
                    {work.title}
                  </div>
                  {work.cover_url && (
                    <Image
                      src={work.cover_url}
                      alt={`Cover of ${work.title}`}
                      fill
                      unoptimized
                      sizes="80px"
                      className="object-cover"
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  <h3 className="line-clamp-2 text-sm font-bold leading-snug text-slate-100">{work.title}</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {work.published_year ?? "Publication year unknown"}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2 pt-3">
                    {work.in_readit && work.work_id ? (
                      <Link
                        href={`/works/${work.work_id}`}
                        className="rounded-lg bg-gradient-to-r from-blue-600 to-blue-500 px-2.5 py-2 text-[11px] font-semibold text-white transition hover:from-blue-500 hover:to-blue-400"
                      >
                        View in ReadIt
                      </Link>
                    ) : (
                      <Link
                        href={`/search?tab=books&q=${encodeURIComponent(work.title)}`}
                        className="rounded-lg bg-gradient-to-r from-orange-600 to-orange-500 px-2.5 py-2 text-[11px] font-semibold text-white transition hover:from-orange-500 hover:to-orange-400"
                      >
                        Find and add
                      </Link>
                    )}
                    {work.external_url && (
                      <a
                        href={work.external_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
                      >
                        Source
                      </a>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

export default function AuthorPage() {
  return (
    <Suspense
      fallback={(
        <main className="mx-auto min-h-screen max-w-5xl px-4 py-10 text-slate-100 sm:px-8">
          <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 text-slate-300">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-400" aria-hidden="true" />
            Loading author...
          </div>
        </main>
      )}
    >
      <AuthorPageContent />
    </Suspense>
  );
}
