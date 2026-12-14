"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { demoBooks, type DemoBook } from "../demoBooks";
import { supabase } from "../supabase";

type SearchTab = "books" | "authors";
type SortMode = "popular" | "top-rated" | "title";

type CatalogBook = Omit<DemoBook, "demo" | "cover_gradient"> & Partial<Pick<DemoBook, "demo" | "cover_gradient">>;

type AuthorResult = {
  name: string;
  books: CatalogBook[];
};

type AccountResult = {
  user_id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
};

const sectionLabels: Record<string, string> = {
  novels: "Novels",
  education: "Education",
  entertainment: "Entertainment",
};

function BookCover({ book }: { book: CatalogBook }) {
  return (
    <div
      className="relative aspect-[2/3] overflow-hidden rounded-lg bg-gradient-to-br from-stone-200 to-stone-400 shadow-sm"
      style={book.cover_gradient ? { backgroundImage: book.cover_gradient } : undefined}
    >
      {book.cover_url ? (
        <Image src={book.cover_url} alt={`Cover of ${book.title}`} fill unoptimized className="object-cover" />
      ) : (
        <div className="absolute inset-0 flex flex-col justify-between p-3 text-white">
          <span className="text-[9px] font-semibold uppercase tracking-[0.2em] opacity-80">
            {book.demo ? "ReadIt sample" : "ReadIt"}
          </span>
          <div className="drop-shadow-sm">
            <p className="font-serif text-base font-bold leading-tight sm:text-lg">{book.title}</p>
            <p className="mt-2 text-[10px] font-medium uppercase tracking-wide opacity-85">{book.author_display}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  const [tab, setTab] = useState<SearchTab>("books");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [catalog, setCatalog] = useState<CatalogBook[]>([]);
  const [accounts, setAccounts] = useState<AccountResult[]>([]);
  const [usingDemo, setUsingDemo] = useState(false);
  const [selectedSection, setSelectedSection] = useState("all");
  const [selectedAuthor, setSelectedAuthor] = useState("all");
  const [readableOnly, setReadableOnly] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>("popular");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const installBooks = useCallback((realBooks: CatalogBook[], searchText = "") => {
    const sampleResults = process.env.NODE_ENV === "development"
      ? demoBooks.filter((book) =>
          !searchText
          || `${book.title} ${book.author_display ?? ""}`.toLowerCase().includes(searchText.toLowerCase()))
      : [];
    setCatalog([...realBooks, ...sampleResults]);
    setUsingDemo(sampleResults.length > 0);
  }, []);

  const loadCatalog = useCallback(async () => {
    const { data, error: catalogError } = await supabase
      .from("works")
      .select("id, title, author_display, description, cover_url, rating_avg, rating_count, like_count, tts_allowed, section")
      .eq("status", "published")
      .eq("visibility", "published")
      .order("title")
      .limit(100);

    if (catalogError) {
      setError(catalogError.message);
      installBooks([], "");
    } else {
      setError("");
      installBooks((data ?? []) as CatalogBook[]);
    }
    setLoading(false);
  }, [installBooks]);

  useEffect(() => {
    let active = true;
    void supabase.from("works")
      .select("id, title, author_display, description, cover_url, rating_avg, rating_count, like_count, tts_allowed, section")
      .eq("status", "published")
      .eq("visibility", "published")
      .order("title")
      .limit(100)
      .then(
        ({ data, error: catalogError }) => {
          if (!active) return;
          if (catalogError) {
            setError(catalogError.message);
            installBooks([], "");
          } else {
            installBooks((data ?? []) as CatalogBook[]);
          }
          setLoading(false);
        },
        (requestError: Error) => {
          if (!active) return;
          setError(requestError.message);
          installBooks([], "");
          setLoading(false);
        }
      );

    return () => {
      active = false;
    };
  }, [installBooks]);

  const runSearch = async (searchText: string, searchTab: SearchTab) => {
    const normalized = searchText.trim();
    setError("");
    setAppliedQuery(normalized);
    setSelectedAuthor("all");

    if (!normalized) {
      setAccounts([]);
      setLoading(true);
      await loadCatalog();
      return;
    }
    if (normalized.length < 2) {
      setAccounts([]);
      setError("Enter at least 2 characters to search.");
      return;
    }

    setLoading(true);
    const pattern = `%${normalized}%`;
    const titleSearch = searchTab === "books"
      ? supabase.from("works")
          .select("id, title, author_display, description, cover_url, rating_avg, rating_count, like_count, tts_allowed, section")
          .eq("status", "published").eq("visibility", "published")
          .ilike("title", pattern).order("title").limit(50)
      : Promise.resolve({ data: [], error: null });
    const authorSearch = supabase.from("works")
      .select("id, title, author_display, description, cover_url, rating_avg, rating_count, like_count, tts_allowed, section")
      .eq("status", "published").eq("visibility", "published")
      .ilike("author_display", pattern).order("title").limit(50);
    const accountSearch = searchTab === "authors"
      ? (async () => {
          const usernameTerm = normalized.toLowerCase().replace(/[^a-z0-9_]/g, "");
          const usernameSearch = usernameTerm.length >= 2
            ? supabase.from("profiles").select("user_id, username, display_name, bio, avatar_url")
                .eq("is_private", false).ilike("username", `%${usernameTerm}%`).limit(25)
            : Promise.resolve({ data: [] as AccountResult[], error: null });
          const displayNameSearch = supabase.from("profiles")
            .select("user_id, username, display_name, bio, avatar_url")
            .eq("is_private", false).ilike("display_name", pattern).limit(25);
          const [usernameResult, displayNameResult] = await Promise.all([usernameSearch, displayNameSearch]);
          const profilesById = new Map<string, AccountResult>();
          for (const profile of [...(usernameResult.data ?? []), ...(displayNameResult.data ?? [])] as AccountResult[]) {
            profilesById.set(profile.user_id, profile);
          }
          return {
            data: [...profilesById.values()],
            error: usernameResult.error || displayNameResult.error,
          };
        })()
      : Promise.resolve({ data: [] as AccountResult[], error: null });
    const [titleResult, authorResult, accountResult] = await Promise.all([titleSearch, authorSearch, accountSearch]);
    setLoading(false);

    if (titleResult.error || authorResult.error || accountResult.error) {
      const message = titleResult.error?.message
        ?? authorResult.error?.message
        ?? accountResult.error?.message
        ?? "Could not search books or profiles.";
      setError(message);
      installBooks([], normalized);
      setAccounts([]);
      return;
    }

    const resultsById = new Map<string, CatalogBook>();
    for (const book of [...(titleResult.data ?? []), ...(authorResult.data ?? [])]) {
      resultsById.set(book.id, book as CatalogBook);
    }
    installBooks([...resultsById.values()], normalized);
    setAccounts(accountResult.data);
  };

  const submitSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runSearch(query, tab);
  };

  const changeTab = async (nextTab: SearchTab) => {
    setTab(nextTab);
    setSelectedAuthor("all");
    await runSearch(query, nextTab);
  };

  const authors = useMemo(() => {
    const byName = new Map<string, AuthorResult>();
    for (const book of catalog) {
      const name = book.author_display?.trim();
      if (!name) continue;
      const key = name.toLocaleLowerCase();
      const author = byName.get(key) ?? { name, books: [] };
      author.books.push(book);
      byName.set(key, author);
    }
    return [...byName.values()].sort((a, b) =>
      b.books.length - a.books.length || a.name.localeCompare(b.name));
  }, [catalog]);

  const sections = useMemo(() => [...new Set(catalog.map((book) => book.section).filter((value): value is string => Boolean(value)))], [catalog]);
  const filteredBooks = useMemo(() => {
    const matches = catalog.filter((book) =>
      (selectedSection === "all" || book.section === selectedSection)
      && (selectedAuthor === "all" || book.author_display === selectedAuthor)
      && (!readableOnly || book.tts_allowed));

    return matches.sort((a, b) => {
      if (sortMode === "top-rated") return Number(b.rating_avg) - Number(a.rating_avg);
      if (sortMode === "title") return a.title.localeCompare(b.title);
      return Number(b.like_count) - Number(a.like_count);
    });
  }, [catalog, readableOnly, selectedAuthor, selectedSection, sortMode]);

  const openAuthor = (authorName: string) => {
    setQuery(authorName);
    setTab("authors");
    setSelectedSection("all");
    setSelectedAuthor("all");
    void runSearch(authorName, "authors");
  };

  const showBooks = (authorName: string) => {
    setQuery(authorName);
    setTab("books");
    setSelectedSection("all");
    setSelectedAuthor("all");
    void runSearch(authorName, "books");
  };

  return (
    <main className="min-h-screen bg-[#f5f4f0] px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 rounded-2xl border border-stone-200 bg-white px-5 py-7 shadow-sm sm:px-8">
          <h1 className="text-center text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">Search Inside</h1>
          <div role="tablist" aria-label="Search category" className="mt-6 flex justify-center gap-8 border-b border-stone-200">
            {([
              ["books", "Books"],
              ["authors", "Authors"],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => void changeTab(value)}
                className={`border-b-2 px-2 pb-3 text-sm font-semibold transition ${
                  tab === value ? "border-blue-700 text-blue-800" : "border-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <form onSubmit={submitSearch} className="mx-auto mt-6 max-w-2xl">
            <label htmlFor="catalog-search" className="sr-only">
              Search {tab}
            </label>
            <div className="flex items-center rounded-xl border-2 border-blue-600 bg-white shadow-sm transition focus-within:ring-4 focus-within:ring-blue-100">
              <input
                id="catalog-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tab === "books" ? "Search books by title or author" : "Search authors or usernames"}
                className="min-w-0 flex-1 rounded-l-xl px-4 py-3.5 text-slate-900 outline-none sm:px-5"
              />
              <button
                type="submit"
                aria-label="Search"
                disabled={loading}
                className="mr-1.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-blue-50 hover:text-blue-800 disabled:opacity-50"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="10.8" cy="10.8" r="6.8" />
                  <path d="m16 16 4.2 4.2" />
                </svg>
              </button>
            </div>
          </form>
        </header>

        {error && <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {usingDemo && (
          <p role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Sample books are shown for development testing only. They are not saved to your catalog.
          </p>
        )}

        {tab === "books" ? (
          <div className="grid items-start gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
            <aside className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">Filter options</h2>
              <fieldset className="mt-5">
                <legend className="mb-2 text-sm font-semibold text-slate-700">Browse books</legend>
                <div className="space-y-1">
                  {[
                    ["top-rated", "Top rated"],
                    ["popular", "Most liked"],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setSortMode(value as SortMode)}
                      className={`block w-full rounded-lg px-3 py-2 text-left text-sm transition ${
                        sortMode === value ? "bg-blue-50 font-semibold text-blue-800" : "text-slate-600 hover:bg-stone-50"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="mt-5 border-t border-stone-100 pt-4">
                <legend className="mb-2 text-sm font-semibold text-slate-700">Sections</legend>
                <label className="flex items-center gap-2 py-1.5 text-sm text-slate-600">
                  <input type="radio" name="section" checked={selectedSection === "all"} onChange={() => setSelectedSection("all")} />
                  All sections
                </label>
                {sections.map((section) => (
                  <label key={section} className="flex items-center gap-2 py-1.5 text-sm text-slate-600">
                    <input type="radio" name="section" checked={selectedSection === section} onChange={() => setSelectedSection(section)} />
                    {sectionLabels[section] ?? section}
                  </label>
                ))}
              </fieldset>

              {authors.length > 0 && (
                <fieldset className="mt-5 border-t border-stone-100 pt-4">
                  <legend className="mb-2 text-sm font-semibold text-slate-700">Authors</legend>
                  <label className="flex items-center gap-2 py-1.5 text-sm text-slate-600">
                    <input type="radio" name="author" checked={selectedAuthor === "all"} onChange={() => setSelectedAuthor("all")} />
                    All authors
                  </label>
                  {authors.slice(0, 8).map((author) => (
                    <label key={author.name} className="flex items-center gap-2 py-1.5 text-sm text-slate-600">
                      <input type="radio" name="author" checked={selectedAuthor === author.name} onChange={() => setSelectedAuthor(author.name)} />
                      <span className="truncate">{author.name}</span>
                    </label>
                  ))}
                </fieldset>
              )}

              <label className="mt-5 flex items-center gap-2 border-t border-stone-100 pt-4 text-sm text-slate-600">
                <input type="checkbox" checked={readableOnly} onChange={(event) => setReadableOnly(event.target.checked)} />
                Read-aloud available
              </label>
            </aside>

            <section aria-labelledby="books-heading">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 id="books-heading" className="text-2xl font-bold text-slate-900">Books</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {loading ? "Loading books..." : `${filteredBooks.length} book${filteredBooks.length === 1 ? "" : "s"}`}
                    {appliedQuery && ` matching “${appliedQuery}”`}
                  </p>
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  Sort by
                  <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)} className="rounded-lg border border-stone-300 bg-white px-3 py-2">
                    <option value="popular">Most liked</option>
                    <option value="top-rated">Top rated</option>
                    <option value="title">Title A–Z</option>
                  </select>
                </label>
              </div>

              {loading ? (
                <p role="status" className="rounded-xl bg-white p-8 text-center text-slate-500">Loading books...</p>
              ) : filteredBooks.length === 0 ? (
                <p className="rounded-xl bg-white p-8 text-center text-slate-600">No books match these filters.</p>
              ) : (
                <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                  {filteredBooks.map((book) => (
                    <li key={book.id} className="group rounded-xl border border-stone-200 bg-white p-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-4">
                      <Link href={`/works/${book.id}`} aria-label={`View ${book.title}`}>
                        <BookCover book={book} />
                      </Link>
                      <div className="pt-3">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-blue-700">
                          {sectionLabels[book.section ?? ""] ?? (book.demo ? "Sample book" : "Book")}
                        </span>
                        <h3 className="mt-1 line-clamp-2 min-h-10 text-sm font-bold leading-snug text-slate-900 sm:text-base">
                          <Link href={`/works/${book.id}`} className="hover:text-blue-800">{book.title}</Link>
                        </h3>
                        {book.author_display && (
                          <button type="button" onClick={() => openAuthor(book.author_display ?? "")}
                            className="mt-1 block max-w-full truncate text-left text-xs text-slate-500 hover:text-blue-700 hover:underline">
                            by {book.author_display}
                          </button>
                        )}
                        <div className="mt-2 flex items-center gap-1 text-xs text-amber-600" aria-label={`Rated ${Number(book.rating_avg).toFixed(1)} out of 5`}>
                          <span aria-hidden="true">★</span>
                          <span className="font-semibold">{Number(book.rating_avg).toFixed(1)}</span>
                          <span className="text-slate-400">({book.rating_count})</span>
                        </div>
                        {book.demo ? (
                          <Link href={`/works/${book.id}`}
                            className="mt-3 block rounded-lg bg-blue-700 px-3 py-2 text-center text-xs font-semibold text-white transition hover:bg-blue-800">
                            View book
                          </Link>
                        ) : (
                          <Link href={`/works/${book.id}`}
                            className="mt-3 block rounded-lg bg-blue-700 px-3 py-2 text-center text-xs font-semibold text-white transition hover:bg-blue-800">
                            Read book
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <div className="mx-auto max-w-5xl space-y-10">
            <section aria-labelledby="authors-heading">
              <div className="mb-4 text-center">
                <h2 id="authors-heading" className="text-2xl font-bold text-slate-900">Book authors</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {loading ? "Loading authors..." : `${authors.length} author${authors.length === 1 ? "" : "s"}`}
                  {appliedQuery && ` matching “${appliedQuery}”`}
                </p>
              </div>
              {loading ? (
                <p role="status" className="rounded-xl bg-white p-8 text-center text-slate-500">Loading authors...</p>
              ) : authors.length === 0 ? (
                <p className="rounded-xl bg-white p-8 text-center text-slate-600">No book authors found.</p>
              ) : (
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {authors.map((author) => (
                    <li key={author.name} className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
                      <h3 className="text-lg font-bold text-slate-900">{author.name}</h3>
                      <p className="mt-1 text-sm text-slate-500">{author.books.length} book{author.books.length === 1 ? "" : "s"}</p>
                      <ul className="mt-3 space-y-2 border-t border-stone-100 pt-3">
                        {author.books.slice(0, 4).map((book) => (
                          <li key={book.id}>
                            {book.demo ? (
                              <span className="text-sm text-slate-700">{book.title}</span>
                            ) : (
                              <Link href={`/works/${book.id}`} className="text-sm text-blue-700 hover:underline">{book.title}</Link>
                            )}
                          </li>
                        ))}
                      </ul>
                      <button type="button" onClick={() => showBooks(author.name)}
                        className="mt-4 text-sm font-semibold text-blue-700 hover:underline">
                        Browse books by author
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="profiles-heading">
              <div className="mb-4 text-center">
                <h2 id="profiles-heading" className="text-2xl font-bold text-slate-900">ReadIt accounts</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Search by username or display name to find readers and authors.
                </p>
              </div>
              {loading ? (
                <p role="status" className="rounded-xl bg-white p-8 text-center text-slate-500">Searching public profiles...</p>
              ) : !appliedQuery ? (
                <p className="rounded-xl bg-white p-8 text-center text-slate-600">
                  Enter a username or display name above to find a public profile.
                </p>
              ) : accounts.length === 0 ? (
                <p className="rounded-xl bg-white p-8 text-center text-slate-600">
                  No public profiles found for “{appliedQuery}”.
                </p>
              ) : (
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {accounts.map((account) => {
                    const name = account.display_name?.trim() || account.username;
                    return (
                      <li key={account.user_id} className="flex flex-col rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
                        <div className="flex items-center gap-3">
                          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-100 font-bold text-orange-800">
                            <span>{name.charAt(0).toUpperCase() || "?"}</span>
                            {account.avatar_url && (
                              <Image
                                src={account.avatar_url}
                                alt=""
                                fill
                                unoptimized
                                sizes="48px"
                                className="object-cover"
                                onError={(event) => {
                                  event.currentTarget.style.display = "none";
                                }}
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate font-bold text-slate-900">{name}</h3>
                            <p className="truncate text-sm text-slate-500">@{account.username}</p>
                          </div>
                        </div>
                        {account.bio && <p className="mt-3 line-clamp-2 text-sm text-slate-600">{account.bio}</p>}
                        <Link
                          href={`/u/${encodeURIComponent(account.username)}`}
                          className="mt-4 rounded-lg bg-blue-700 px-3 py-2 text-center text-sm font-semibold text-white transition hover:bg-blue-800"
                        >
                          View profile and follow
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
