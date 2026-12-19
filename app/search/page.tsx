"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { demoBooks, type DemoBook } from "../demoBooks";
import type { BookSearchResponse, ExternalAuthorResult, ExternalBook } from "../lib/bookCatalogTypes";
import { externalAuthorPath, externalBookKey } from "../lib/bookCatalogTypes";
import { supabase } from "../supabase";

type SearchTab = "books" | "authors" | "isbn";
type SortMode = "relevance" | "newest" | "popular";

type CatalogBook = Omit<DemoBook, "demo" | "cover_gradient"> & Partial<Pick<DemoBook, "demo" | "cover_gradient">> & {
  source_type?: string | null;
  published_year?: number | null;
  publisher?: string | null;
  language?: string | null;
  subjects?: string[] | null;
  isbn_10?: string | null;
  isbn_13?: string | null;
  created_at?: string | null;
};

const LOCAL_BOOK_COLUMNS = "id, title, author_display, description, cover_url, rating_avg, rating_count, like_count, tts_allowed, section, source_type, published_year, publisher, language, subjects, isbn_10, isbn_13, created_at";
const LEGACY_LOCAL_BOOK_COLUMNS = "id, title, author_display, description, cover_url, rating_avg, rating_count, like_count, tts_allowed, section, source_type";

function isMissingCatalogSupport(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return error.code === "PGRST202"
    || error.code === "42883"
    || error.code === "42703"
    || error.code === "PGRST204"
    || message.includes("search_readit_works")
    || message.includes("could not find the function")
    || message.includes("does not exist")
    || message.includes("published_year")
    || message.includes("publisher")
    || message.includes("language")
    || message.includes("subjects")
    || message.includes("isbn_10")
    || message.includes("isbn_13");
}

async function loadLocalCatalog(fallbackLegacy = false): Promise<CatalogBook[]> {
  const selectColumns = fallbackLegacy ? LEGACY_LOCAL_BOOK_COLUMNS : LOCAL_BOOK_COLUMNS;
  const { data, error } = await supabase
    .from("works")
    .select(selectColumns)
    .eq("status", "published")
    .eq("visibility", "published")
    .order("title")
    .limit(100);
  if (error) {
    if (!fallbackLegacy && isMissingCatalogSupport(error)) {
      return loadLocalCatalog(true);
    }
    throw new Error(error.message);
  }
  return (data ?? []) as unknown as CatalogBook[];
}

async function searchLocalBooks(query: string, searchTab: SearchTab): Promise<CatalogBook[]> {
  const rpcQuery = searchTab === "isbn"
    ? query.replace(/[\s-]/g, "").toUpperCase()
    : query;
  const { data, error } = await supabase.rpc("search_readit_works", {
    p_query: rpcQuery,
    p_limit: 50,
  });
  if (!error && Array.isArray(data)) {
    const books = data as unknown as CatalogBook[];
    if (searchTab === "isbn") {
      const normalized = query.replace(/[\s-]/g, "").toUpperCase();
      return books.filter((book) =>
        (book.isbn_13 ?? "").toUpperCase() === normalized
        || (book.isbn_10 ?? "").toUpperCase() === normalized);
    }
    return books;
  }
  if (error && !isMissingCatalogSupport(error)) {
    throw new Error(error.message);
  }

  const legacyColumns = LEGACY_LOCAL_BOOK_COLUMNS;
  const pattern = `%${query}%`;
  const normalizedIsbn = query.replace(/[\s-]/g, "").toUpperCase();
  const queries: Array<PromiseLike<{ data: unknown; error: { message: string } | null }>> = [];

  if (searchTab !== "authors") {
    queries.push(
      supabase.from("works").select(legacyColumns)
        .eq("status", "published").eq("visibility", "published")
        .ilike("title", pattern).order("title").limit(50),
    );
  }
  if (searchTab !== "isbn") {
    queries.push(
      supabase.from("works").select(legacyColumns)
        .eq("status", "published").eq("visibility", "published")
        .ilike("author_display", pattern).order("title").limit(50),
    );
  }
  if (isIsbnSearch(query)) {
    queries.push(
      supabase.from("works").select(legacyColumns)
        .eq("status", "published").eq("visibility", "published")
        .or(`isbn_10.eq.${normalizedIsbn},isbn_13.eq.${normalizedIsbn}`)
        .limit(10),
    );
  } else if (searchTab === "isbn") {
    return [];
  }

  const results = await Promise.all(queries);
  const firstError = results.find((result) => result.error)?.error;
  if (firstError) throw new Error(firstError.message);
  const byId = new Map<string, CatalogBook>();
  for (const result of results) {
    for (const book of (result.data ?? []) as unknown as CatalogBook[]) {
      byId.set(book.id, book);
    }
  }
  return [...byId.values()];
}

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
  novels: "Community",
  education: "Learning",
  samples: "Sample previews",
};

const sourceLabels: Record<string, string> = {
  openlibrary: "Open Library",
  googlebooks: "Google Books",
};

const darkCoverPalettes = [
  "bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950",
  "bg-gradient-to-br from-sky-700 via-blue-900 to-slate-950",
  "bg-gradient-to-br from-indigo-600 via-violet-900 to-slate-950",
  "bg-gradient-to-br from-cyan-700 via-blue-900 to-slate-950",
];

function darkCoverPalette(title: string) {
  let hash = 0;
  for (let index = 0; index < title.length; index += 1) {
    hash = (hash * 31 + title.charCodeAt(index)) >>> 0;
  }
  return darkCoverPalettes[hash % darkCoverPalettes.length];
}

function normalizeMatchText(value: string) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function isIsbnSearch(value: string) {
  return /^(?:\d{9}[\dXx]|\d{13})$/.test(value.replace(/[\s-]/g, ""));
}

function primaryAuthorName(value: string | null | undefined) {
  return (value ?? "").split(",")[0]?.trim() ?? "";
}

function formatCompactCount(value: number | string | null | undefined) {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) return "0";
  if (numeric >= 1_000_000) return `${(numeric / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (numeric >= 1_000) return `${(numeric / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return numeric.toLocaleString();
}

function bookRelevanceScore(book: CatalogBook, query: string) {
  const normalizedQuery = normalizeMatchText(query);
  if (!normalizedQuery) return 0;
  const title = normalizeMatchText(book.title);
  const author = normalizeMatchText(book.author_display ?? "");
  const isbn = normalizeMatchText(`${book.isbn_10 ?? ""} ${book.isbn_13 ?? ""}`);
  const publisher = normalizeMatchText(book.publisher ?? "");
  const subjects = normalizeMatchText((book.subjects ?? []).join(" "));
  const language = normalizeMatchText(book.language ?? "");
  const year = String(book.published_year ?? "");
  let score = 0;
  if (title === normalizedQuery) score += 1000;
  else if (title.startsWith(normalizedQuery)) score += 600;
  else if (title.includes(normalizedQuery)) score += 400;
  if (author === normalizedQuery) score += 500;
  else if (author.includes(normalizedQuery)) score += 250;
  if (isbn.includes(normalizedQuery)) score += 400;
  if (publisher.includes(normalizedQuery)) score += 120;
  if (subjects.includes(normalizedQuery)) score += 120;
  if (language === normalizedQuery) score += 80;
  if (year && year === normalizedQuery) score += 80;
  return score;
}

function externalPopularityScore(book: ExternalBook) {
  const ratingsCount = Number(book.ratings_count ?? 0);
  const ratingsAverage = Number(book.ratings_average ?? 0);
  const editionCount = Number(book.edition_count ?? 0);
  return ratingsCount * ratingsAverage + editionCount * 0.1;
}

function BookCover({ book }: { book: CatalogBook }) {
  return (
    <div className={`relative aspect-[2/3] overflow-hidden rounded-lg ${darkCoverPalette(book.title)} shadow-[0_18px_35px_-20px_rgba(2,8,23,0.9)] ring-1 ring-white/10`}>
      {book.cover_url ? (
        <Image src={book.cover_url} alt={`Cover of ${book.title}`} fill unoptimized className="object-cover" />
      ) : (
        <div className="absolute inset-0 flex flex-col justify-between p-2.5 text-white">
          <span className="text-[8px] font-semibold uppercase tracking-[0.18em] text-blue-100/80">
            {book.demo ? "ReadIt sample" : "ReadIt"}
          </span>
          <div className="drop-shadow-sm">
            <p className="line-clamp-3 font-serif text-xs font-bold leading-tight text-white/90 sm:text-sm">{book.title}</p>
            <p className="mt-1.5 line-clamp-1 text-[9px] font-medium uppercase tracking-wide text-slate-300/85">{book.author_display}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function ExternalBookCover({ book }: { book: ExternalBook }) {
  const authorText = book.authors.map((author) => author.name).join(", ");
  return (
    <div className={`relative aspect-[2/3] overflow-hidden rounded-lg ${darkCoverPalette(book.title)} shadow-[0_18px_35px_-20px_rgba(2,8,23,0.9)] ring-1 ring-white/10`}>
      <div className="absolute inset-0 flex flex-col justify-between p-2.5 text-white/90">
        <span className="text-[8px] font-semibold uppercase tracking-[0.18em] text-blue-100/75">Global catalog</span>
        <div>
          <p className="line-clamp-3 font-serif text-[11px] font-bold leading-tight text-white/90 sm:text-xs">{book.title}</p>
          {authorText && <p className="mt-1.5 line-clamp-1 text-[9px] font-medium leading-tight text-slate-300/85">{authorText}</p>}
        </div>
      </div>
      {book.cover_url && (
        <Image
          src={book.cover_url}
          alt={`Cover of ${book.title}`}
          fill
          unoptimized
          className="object-cover"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      )}
    </div>
  );
}

function ExternalAuthorAvatar({ author }: { author: ExternalAuthorResult }) {
  const initial = author.name.trim().charAt(0).toUpperCase() || "?";
  return (
    <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 font-bold text-white ring-1 ring-white/10">
      <span>{initial}</span>
      {author.photo_url && (
        <Image
          src={author.photo_url}
          alt=""
          fill
          unoptimized
          sizes="56px"
          className="object-cover"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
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
  const [externalBooks, setExternalBooks] = useState<ExternalBook[]>([]);
  const [externalAuthors, setExternalAuthors] = useState<ExternalAuthorResult[]>([]);
  const [externalSource, setExternalSource] = useState("");
  const [usingDemo, setUsingDemo] = useState(false);
  const [selectedSection, setSelectedSection] = useState("all");
  const [selectedAuthor, setSelectedAuthor] = useState("all");
  const [selectedSubject, setSelectedSubject] = useState("all");
  const [languageFilter, setLanguageFilter] = useState("all");
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const [formatFilter, setFormatFilter] = useState<"all" | "readit" | "readaloud" | "external">("all");
  const [sortMode, setSortMode] = useState<SortMode>("relevance");
  const [pendingImport, setPendingImport] = useState<ExternalBook | null>(null);
  const [loading, setLoading] = useState(true);
  const [externalLoading, setExternalLoading] = useState(false);
  const [error, setError] = useState("");
  const [externalError, setExternalError] = useState("");
  const [notice, setNotice] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [savedWorkIds, setSavedWorkIds] = useState<Set<string>>(new Set());
  const [wantShelfId, setWantShelfId] = useState<string | null>(null);
  const [savingWorkId, setSavingWorkId] = useState<string | null>(null);
  const [importingKey, setImportingKey] = useState<string | null>(null);
  const searchRequest = useRef(0);
  const lastSearchRef = useRef("");
  const runSearchRef = useRef<(searchText: string, searchTab: SearchTab) => Promise<void>>(async () => {});

  const installBooks = useCallback((realBooks: CatalogBook[], searchText = "", includeSamples = true) => {
    const sampleResults = includeSamples && process.env.NODE_ENV === "development"
      ? demoBooks.filter((book) =>
          !searchText
          || `${book.title} ${book.author_display ?? ""}`.toLowerCase().includes(searchText.toLowerCase()))
      : [];
    setCatalog([...realBooks, ...sampleResults]);
    setUsingDemo(sampleResults.length > 0);
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      const rows = await loadLocalCatalog();
      setError("");
      installBooks(rows);
    } catch (catalogError) {
      setError(catalogError instanceof Error ? catalogError.message : "Could not load the ReadIt catalog.");
      installBooks([], "", false);
    }
    setLoading(false);
  }, [installBooks]);

  useEffect(() => {
    let active = true;
    void loadLocalCatalog().then(
      (rows) => {
        if (!active) return;
        setError("");
        installBooks(rows);
        setLoading(false);
      },
      (catalogError: unknown) => {
        if (!active) return;
        setError(catalogError instanceof Error ? catalogError.message : "Could not load the ReadIt catalog.");
        installBooks([], "", false);
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [installBooks]);

  useEffect(() => {
    let active = true;

    void supabase.auth.getUser().then(({ data }) => {
      if (active) setUserId(data.user?.id ?? null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUserId(session?.user?.id ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadSavedBooks = async () => {
      await Promise.resolve();
      if (!active) return;
      if (!userId) {
        setSavedWorkIds(new Set());
        setWantShelfId(null);
        return;
      }

      const { data, error: shelvesError } = await supabase
        .from("library_shelves")
        .select("id, name, shelf_books(work_id)")
        .eq("user_id", userId);

      if (!active || shelvesError) return;
      const rows = (data ?? []) as unknown as {
        id: string;
        name: string;
        shelf_books: { work_id: string }[] | null;
      }[];
      const nextSaved = new Set<string>();
      rows.forEach((shelf) => {
        (shelf.shelf_books ?? []).forEach((item) => nextSaved.add(item.work_id));
      });
      const wantShelf = rows.find((shelf) => shelf.name.trim().toLowerCase() === "want to read");
      setSavedWorkIds(nextSaved);
      setWantShelfId(wantShelf?.id ?? null);
    };

    void loadSavedBooks();
    return () => {
      active = false;
    };
  }, [userId]);

  const fetchExternalSearch = useCallback(async (searchText: string, searchTab: SearchTab) => {
    const apiType = searchTab === "isbn" ? "books" : searchTab;
    const response = await fetch(
      `/api/books/search?q=${encodeURIComponent(searchText)}&type=${apiType}&limit=20`,
      { headers: { Accept: "application/json" } },
    );
    const payload = await response.json().catch(() => ({})) as BookSearchResponse;
    if (!response.ok) {
      throw new Error(payload.error || "Could not search the global book catalog.");
    }
    return payload;
  }, []);

  const runSearch = async (searchText: string, searchTab: SearchTab) => {
    const normalized = searchText.trim();
    const requestId = searchRequest.current + 1;
    searchRequest.current = requestId;
    lastSearchRef.current = `${searchTab}:${normalized.toLowerCase()}`;
    setError("");
    setExternalError("");
    setNotice("");
    setAppliedQuery(normalized);
    setSelectedSection("all");
    setSelectedAuthor("all");
    setSelectedSubject("all");
    setLanguageFilter("all");
    setYearFrom("");
    setYearTo("");
    setFormatFilter("all");
    setSortMode("relevance");

    if (!normalized) {
      setAccounts([]);
      setExternalBooks([]);
      setExternalAuthors([]);
      setExternalSource("");
      setExternalLoading(false);
      setLoading(true);
      await loadCatalog();
      return;
    }

    if (searchTab === "isbn" && !isIsbnSearch(normalized)) {
      setAccounts([]);
      setExternalBooks([]);
      setExternalAuthors([]);
      setExternalSource("");
      setExternalLoading(false);
      setLoading(false);
      setError("Enter a valid ISBN-10 or ISBN-13. Spaces and hyphens are allowed.");
      installBooks([], "", false);
      return;
    }

    if (normalized.length < 2) {
      setAccounts([]);
      setExternalBooks([]);
      setExternalAuthors([]);
      setExternalSource("");
      setExternalLoading(false);
      setLoading(false);
      setError("Enter at least 2 characters to search.");
      return;
    }

    setLoading(true);
    setExternalLoading(true);
    setExternalBooks([]);
    setExternalAuthors([]);
    setExternalSource("");

    const pattern = `%${normalized}%`;
    let localErrorMessage = "";
    const localSearch = searchLocalBooks(normalized, searchTab).catch((localFailure: unknown) => {
      localErrorMessage = localFailure instanceof Error
        ? localFailure.message
        : "Could not search ReadIt books.";
      return [] as CatalogBook[];
    });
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
    const externalSearch = fetchExternalSearch(normalized, searchTab).catch((externalFailure: unknown) => {
      if (searchRequest.current === requestId) {
        setExternalError(externalFailure instanceof Error
          ? externalFailure.message
          : "Could not search the global book catalog.");
        setExternalLoading(false);
      }
      return null;
    });

    try {
      const [localBooks, accountResult, externalResult] = await Promise.all([
        localSearch,
        accountSearch,
        externalSearch,
      ]);

      if (searchRequest.current !== requestId) return;
      setLoading(false);
      setExternalLoading(false);

      if (localErrorMessage || accountResult.error) {
        setError(localErrorMessage || accountResult.error?.message || "Could not search books or profiles.");
        installBooks([], "", false);
        setAccounts([]);
      } else {
        installBooks(localBooks, searchTab === "isbn" ? "" : normalized, searchTab !== "isbn");
        setAccounts(accountResult.data);
      }

      if (externalResult) {
        setExternalSource(externalResult.source ?? "");
        setExternalBooks(externalResult.books ?? []);
        setExternalAuthors(externalResult.authors ?? []);
      }
    } catch (searchFailure) {
      if (searchRequest.current !== requestId) return;
      setLoading(false);
      setExternalLoading(false);
      setError(searchFailure instanceof Error ? searchFailure.message : "Could not search books or profiles.");
      installBooks([], "", false);
      setAccounts([]);
    }
  };

  useEffect(() => {
    runSearchRef.current = runSearch;
  });

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || trimmed.length < 2) return;
    if (tab === "isbn" && !isIsbnSearch(trimmed)) return;
    const key = `${tab}:${trimmed.toLowerCase()}`;
    if (lastSearchRef.current === key) return;
    const timer = window.setTimeout(() => {
      void runSearchRef.current(trimmed, tab);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, tab]);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const initialQuery = searchParams.get("q")?.trim() ?? "";
    const tabParam = searchParams.get("tab");
    const initialTab: SearchTab = tabParam === "authors" ? "authors" : tabParam === "isbn" ? "isbn" : "books";
    if (!initialQuery && initialTab === "books") return;
    const timer = window.setTimeout(() => {
      setTab(initialTab);
      if (initialQuery) setQuery(initialQuery);
      if (initialQuery.length >= 2) {
        lastSearchRef.current = "";
        void runSearchRef.current(initialQuery, initialTab);
      } else if (initialQuery) {
        setAppliedQuery(initialQuery);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!pendingImport) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !importingKey) setPendingImport(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingImport, importingKey]);

  const submitSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runSearch(query, tab);
  };

  const changeTab = async (nextTab: SearchTab) => {
    setTab(nextTab);
    await runSearch(query, nextTab);
  };

  const importBook = async (book: ExternalBook) => {
    const key = externalBookKey(book);
    if (!userId) {
      setExternalError("Sign in to add books to ReadIt.");
      setPendingImport(null);
      return;
    }

    setImportingKey(key);
    setExternalError("");
    setNotice("");

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) throw new Error("Your session expired. Sign in again.");

      const response = await fetch("/api/books/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ source: book.source, external_id: book.external_id }),
      });
      const payload = await response.json().catch(() => ({})) as {
        work_id?: string;
        error?: string;
        cover_copied?: boolean;
      };
      if (!response.ok || !payload.work_id) {
        throw new Error(payload.error || "Could not add this book to ReadIt.");
      }

      setExternalBooks((current) => current.map((item) => externalBookKey(item) === key
        ? { ...item, in_readit: true, work_id: payload.work_id }
        : item));
      setNotice(`"${book.title}" was added to ReadIt.${payload.cover_copied ? " The cover was copied to ReadIt storage." : ""}`);
    } catch (importFailure) {
      setExternalError(importFailure instanceof Error
        ? importFailure.message
        : "Could not add this book to ReadIt.");
    } finally {
      setImportingKey(null);
      setPendingImport(null);
    }
  };

  const addLocalBookToLibrary = async (book: CatalogBook) => {
    if (!userId || book.demo) return;
    if (savedWorkIds.has(book.id)) {
      setNotice(`“${book.title}” is already in your library.`);
      return;
    }

    setSavingWorkId(book.id);
    setError("");
    setNotice("");

    try {
      let targetShelfId = wantShelfId;

      if (!targetShelfId) {
        const { data: createdShelf, error: createError } = await supabase
          .from("library_shelves")
          .insert({ user_id: userId, name: "Want to Read" })
          .select("id, name")
          .single();

        if (createError) {
          const { data: existingShelf, error: existingError } = await supabase
            .from("library_shelves")
            .select("id, name")
            .eq("user_id", userId)
            .ilike("name", "Want to Read")
            .maybeSingle();
          if (existingError || !existingShelf) throw new Error(createError.message);
          targetShelfId = existingShelf.id;
        } else if (createdShelf) {
          targetShelfId = createdShelf.id;
        }
        if (targetShelfId) setWantShelfId(targetShelfId);
      }

      if (!targetShelfId) throw new Error("Could not find a shelf for this book.");

      const { error: addError } = await supabase
        .from("shelf_books")
        .insert({ shelf_id: targetShelfId, work_id: book.id });
      if (addError && addError.code !== "23505") throw new Error(addError.message);

      setSavedWorkIds((current) => new Set(current).add(book.id));
      setNotice(`“${book.title}” was added to your Want to Read shelf.`);
    } catch (saveFailure) {
      setError(saveFailure instanceof Error ? saveFailure.message : "Could not update your library.");
    } finally {
      setSavingWorkId(null);
    }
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
  const subjectOptions = useMemo(() => {
    const values = new Set<string>();
    for (const book of catalog) {
      for (const subject of book.subjects ?? []) {
        if (subject.trim()) values.add(subject.trim());
      }
    }
    for (const book of externalBooks) {
      for (const subject of book.subjects ?? []) {
        if (subject.trim()) values.add(subject.trim());
      }
    }
    return [...values].sort((a, b) => a.localeCompare(b)).slice(0, 60);
  }, [catalog, externalBooks]);
  const languageOptions = useMemo(() => {
    const values = new Set<string>();
    for (const book of catalog) {
      if (book.language?.trim()) values.add(book.language.trim());
    }
    for (const book of externalBooks) {
      if (book.language?.trim()) values.add(book.language.trim());
    }
    return [...values].sort((a, b) => a.localeCompare(b));
  }, [catalog, externalBooks]);

  const yearFromNumber = Number.parseInt(yearFrom, 10);
  const yearToNumber = Number.parseInt(yearTo, 10);
  const hasYearFrom = Number.isFinite(yearFromNumber);
  const hasYearTo = Number.isFinite(yearToNumber);

  const filteredBooks = useMemo(() => {
    const matches = catalog.filter((book) => {
      if (selectedSection !== "all" && book.section !== selectedSection) return false;
      if (selectedAuthor !== "all" && book.author_display !== selectedAuthor) return false;
      if (formatFilter === "external") return false;
      if (formatFilter === "readaloud" && !book.tts_allowed) return false;

      if (selectedSubject !== "all") {
        const subjectMatch = (book.subjects ?? []).some((subject) =>
          subject.toLowerCase() === selectedSubject.toLowerCase());
        const sectionMatch = Boolean(book.section)
          && (sectionLabels[book.section ?? ""] ?? book.section ?? "").toLowerCase() === selectedSubject.toLowerCase();
        if (!subjectMatch && !sectionMatch) return false;
      }
      if (languageFilter !== "all"
        && (book.language ?? "").toLowerCase() !== languageFilter.toLowerCase()) return false;

      const year = book.published_year ?? null;
      if (hasYearFrom && (year === null || year < yearFromNumber)) return false;
      if (hasYearTo && (year === null || year > yearToNumber)) return false;
      return true;
    });

    return matches.sort((a, b) => {
      if (sortMode === "newest") {
        return (b.published_year ?? -Infinity) - (a.published_year ?? -Infinity)
          || a.title.localeCompare(b.title);
      }
      if (sortMode === "popular") return Number(b.like_count) - Number(a.like_count);
      const relevanceDifference = bookRelevanceScore(b, appliedQuery) - bookRelevanceScore(a, appliedQuery);
      if (relevanceDifference !== 0) return relevanceDifference;
      const score = (book: CatalogBook) =>
        Number(book.rating_avg) * Number(book.rating_count ?? 0) + Number(book.like_count ?? 0);
      return score(b) - score(a) || a.title.localeCompare(b.title);
    });
  }, [appliedQuery, catalog, formatFilter, hasYearFrom, hasYearTo, languageFilter, selectedAuthor, selectedSection, selectedSubject, sortMode, yearFromNumber, yearToNumber]);

  const visibleExternalBooks = useMemo(() => {
    const localIds = new Set(catalog.map((book) => book.id));
    const localMatches = new Set(catalog.map((book) =>
      `${normalizeMatchText(book.title)}|${normalizeMatchText(primaryAuthorName(book.author_display))}`));

    const filtered = externalBooks.filter((book) => {
      if (book.work_id && localIds.has(book.work_id)) return false;
      const key = `${normalizeMatchText(book.title)}|${normalizeMatchText(book.authors[0]?.name ?? "")}`;
      if (localMatches.has(key)) return false;
      if (formatFilter === "readit" || formatFilter === "readaloud") return false;
      if (selectedSubject !== "all"
        && !(book.subjects ?? []).some((subject) =>
          subject.toLowerCase() === selectedSubject.toLowerCase())) return false;
      if (languageFilter !== "all"
        && (book.language ?? "").toLowerCase() !== languageFilter.toLowerCase()) return false;
      const year = book.published_year ?? null;
      if (hasYearFrom && (year === null || year < yearFromNumber)) return false;
      if (hasYearTo && (year === null || year > yearToNumber)) return false;
      return true;
    });

    if (sortMode === "newest") {
      return [...filtered].sort((a, b) =>
        (b.published_year ?? -Infinity) - (a.published_year ?? -Infinity)
        || a.title.localeCompare(b.title));
    }
    if (sortMode === "popular") {
      return [...filtered].sort((a, b) =>
        externalPopularityScore(b) - externalPopularityScore(a)
        || a.title.localeCompare(b.title));
    }
    return filtered;
  }, [catalog, externalBooks, formatFilter, hasYearFrom, hasYearTo, languageFilter, selectedSubject, sortMode, yearFromNumber, yearToNumber]);

  const visibleExternalAuthors = useMemo(() => {
    const localNames = new Set(authors.map((author) => normalizeMatchText(author.name)));
    return externalAuthors.filter((author) => !localNames.has(normalizeMatchText(author.name)));
  }, [authors, externalAuthors]);

  const externalSourceLabel = externalSource === "googlebooks"
    ? "Google Books"
    : externalSource === "openlibrary"
      ? "Open Library"
      : "the global catalog";

  const openAuthor = (authorName: string) => {
    setQuery(authorName);
    setTab("authors");
    void runSearch(authorName, "authors");
  };

  const showBooks = (authorName: string) => {
    setQuery(authorName);
    setTab("books");
    void runSearch(authorName, "books");
  };

  const sectionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const book of catalog) {
      if (!book.section) continue;
      counts[book.section] = (counts[book.section] ?? 0) + 1;
    }
    return counts;
  }, [catalog]);

  const authoredBookCount = useMemo(
    () => authors.reduce((total, author) => total + author.books.length, 0),
    [authors],
  );

  const hasActiveFilters = selectedSection !== "all"
    || selectedAuthor !== "all"
    || selectedSubject !== "all"
    || languageFilter !== "all"
    || Boolean(yearFrom)
    || Boolean(yearTo)
    || formatFilter !== "all"
    || sortMode !== "relevance";

  const clearFilters = () => {
    setSelectedSection("all");
    setSelectedAuthor("all");
    setSelectedSubject("all");
    setLanguageFilter("all");
    setYearFrom("");
    setYearTo("");
    setFormatFilter("all");
    setSortMode("relevance");
  };

  const totalBookResults = filteredBooks.length + (appliedQuery ? visibleExternalBooks.length : 0);
  const totalAuthorResults = authors.length + (appliedQuery ? visibleExternalAuthors.length : 0);

  return (
    <main className="min-h-screen bg-transparent px-4 py-6 text-slate-100 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1480px]">
        <header className="mb-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-[26px]">
                  {appliedQuery ? (
                    <>Search results for <span className="text-blue-200">“{appliedQuery}”</span></>
                  ) : (
                    "Search Inside"
                  )}
                </h1>
                <p aria-live="polite" className="text-sm font-medium text-slate-400">
                  {tab !== "authors"
                    ? loading
                      ? "Loading books..."
                      : `· ${totalBookResults.toLocaleString()} book${totalBookResults === 1 ? "" : "s"} ${appliedQuery ? "found" : "available"}`
                    : loading
                      ? "Loading authors..."
                      : `· ${totalAuthorResults.toLocaleString()} author${totalAuthorResults === 1 ? "" : "s"} ${appliedQuery ? "found" : "available"}`}
                </p>
              </div>
              {!appliedQuery && (
                <p className="mt-1 text-sm text-slate-500">
                  Find books already in ReadIt or search the wider catalog by title, author, or ISBN.
                </p>
              )}
            </div>
            <div role="tablist" aria-label="Search category" className="inline-flex w-fit shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
              {([
                ["books", "Books"],
                ["authors", "Authors"],
                ["isbn", "ISBN"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  onClick={() => void changeTab(value)}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    tab === value
                      ? "bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)]"
                      : "text-slate-300 hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <form onSubmit={submitSearch} className="mt-4">
            <label htmlFor="catalog-search" className="sr-only">
              Search {tab}
            </label>
            <div className="flex items-center rounded-xl border border-blue-400/40 bg-[#08162b] shadow-[0_18px_40px_-30px_rgba(2,8,23,0.9)] transition focus-within:border-blue-400/80 focus-within:ring-4 focus-within:ring-blue-500/15">
              <input
                id="catalog-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tab === "books"
                  ? "Search by title, author, ISBN, publisher, subject, language, or year"
                  : tab === "isbn"
                    ? "Enter ISBN-10 or ISBN-13"
                    : "Search authors or usernames"}
                className="min-w-0 flex-1 rounded-xl bg-transparent px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none sm:px-4"
              />
              <span aria-hidden="true" className="mr-1 hidden h-9 w-9 shrink-0 items-center justify-center text-slate-500 sm:inline-flex">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <path d="M4 7h8M17 7h3M4 17h3M12 17h8M4 12h4M13 12h7" />
                  <circle cx="14.5" cy="7" r="1.8" />
                  <circle cx="10.5" cy="17" r="1.8" />
                  <circle cx="11" cy="12" r="1.8" />
                </svg>
              </span>
              <button
                type="submit"
                aria-label="Search"
                disabled={loading || externalLoading}
                className="mr-1.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400 disabled:opacity-50"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="10.8" cy="10.8" r="6.8" />
                  <path d="m16 16 4.2 4.2" />
                </svg>
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {tab === "isbn"
                ? "ISBN lookup searches ReadIt first, then Open Library with Google Books as a fallback. Typing searches automatically after 300ms."
                : "ReadIt results appear first. Global results use Open Library with Google Books as a fallback. Typing searches automatically after 300ms."}
            </p>
          </form>
        </header>

        {error && <p role="alert" className="mb-5 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
        {externalError && (
          <p role="alert" className="mb-5 rounded-xl border border-amber-400/20 bg-amber-500/10 p-3 text-sm text-amber-200">
            {externalError}
          </p>
        )}
        {notice && (
          <p role="status" className="mb-5 rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3 text-sm text-emerald-200">
            {notice}
          </p>
        )}
        {usingDemo && (
          <p role="status" className="mb-5 rounded-xl border border-amber-400/20 bg-amber-500/10 p-3 text-sm text-amber-200">
            Sample books are shown for development testing only. They are not saved to your catalog.
          </p>
        )}

        {tab !== "authors" ? (
          <div className="grid items-start gap-5 lg:grid-cols-[216px_minmax(0,1fr)] xl:gap-6">
            <aside className="self-start rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-4 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur lg:sticky lg:top-24">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-100">Filter options</h2>
                <span aria-hidden="true" className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.04] text-slate-400 ring-1 ring-white/10">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                    <path d="M4 7h8M17 7h3M4 17h3M12 17h8M4 12h4M13 12h7" />
                    <circle cx="14.5" cy="7" r="1.8" />
                    <circle cx="10.5" cy="17" r="1.8" />
                    <circle cx="11" cy="12" r="1.8" />
                  </svg>
                </span>
              </div>

              <div className="mt-3 sm:columns-2 sm:gap-5 lg:columns-1">
              <fieldset className="mb-3 break-inside-avoid">
                <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Categories</legend>
                <div className="space-y-0.5">
                  <label className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition hover:bg-white/[0.05] ${selectedSection === "all" ? "font-semibold text-blue-200" : "text-slate-300"}`}>
                    <span className="flex min-w-0 items-center gap-2">
                      <input type="checkbox" name="section" checked={selectedSection === "all"} onChange={() => setSelectedSection("all")} className="h-3.5 w-3.5 rounded accent-blue-500" />
                      <span className="truncate">All categories</span>
                    </span>
                    <span className="text-[11px] font-normal tabular-nums text-slate-500">{catalog.length}</span>
                  </label>
                  {sections.map((section) => (
                    <label key={section} className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition hover:bg-white/[0.05] ${selectedSection === section ? "font-semibold text-blue-200" : "text-slate-300"}`}>
                      <span className="flex min-w-0 items-center gap-2">
                        <input type="checkbox" name="section" checked={selectedSection === section} onChange={() => setSelectedSection(selectedSection === section ? "all" : section)} className="h-3.5 w-3.5 rounded accent-blue-500" />
                        <span className="truncate">{sectionLabels[section] ?? section}</span>
                      </span>
                      <span className="text-[11px] font-normal tabular-nums text-slate-500">{sectionCounts[section] ?? 0}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {authors.length > 0 && (
                <fieldset className="mb-3 break-inside-avoid border-t border-white/[0.08] pt-3">
                  <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Authors</legend>
                  <div className="max-h-40 space-y-0.5 overflow-y-auto pr-1">
                    <label className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition hover:bg-white/[0.05] ${selectedAuthor === "all" ? "font-semibold text-blue-200" : "text-slate-300"}`}>
                      <span className="flex min-w-0 items-center gap-2">
                        <input type="checkbox" name="author" checked={selectedAuthor === "all"} onChange={() => setSelectedAuthor("all")} className="h-3.5 w-3.5 rounded accent-blue-500" />
                        <span className="truncate">All authors</span>
                      </span>
                      <span className="text-[11px] font-normal tabular-nums text-slate-500">{authoredBookCount}</span>
                    </label>
                    {authors.map((author) => (
                      <label key={author.name} className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition hover:bg-white/[0.05] ${selectedAuthor === author.name ? "font-semibold text-blue-200" : "text-slate-300"}`}>
                        <span className="flex min-w-0 items-center gap-2">
                          <input type="checkbox" name="author" checked={selectedAuthor === author.name} onChange={() => setSelectedAuthor(selectedAuthor === author.name ? "all" : author.name)} className="h-3.5 w-3.5 rounded accent-blue-500" />
                          <span className="truncate">{author.name}</span>
                        </span>
                        <span className="text-[11px] font-normal tabular-nums text-slate-500">{author.books.length}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              <fieldset className="mb-3 break-inside-avoid border-t border-white/[0.08] pt-3">
                <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Genre / subject</legend>
                <select
                  aria-label="Genre or subject"
                  value={selectedSubject}
                  onChange={(event) => setSelectedSubject(event.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#08162b] px-2 py-1.5 text-xs text-slate-200 focus:border-blue-400/70 focus:outline-none"
                >
                  <option value="all">All genres / subjects</option>
                  {subjectOptions.map((subject) => (
                    <option key={subject} value={subject}>{subject}</option>
                  ))}
                </select>
              </fieldset>

              <fieldset className="mb-3 break-inside-avoid border-t border-white/[0.08] pt-3">
                <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Language</legend>
                <select
                  aria-label="Language"
                  value={languageFilter}
                  onChange={(event) => setLanguageFilter(event.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#08162b] px-2 py-1.5 text-xs text-slate-200 focus:border-blue-400/70 focus:outline-none"
                >
                  <option value="all">All languages</option>
                  {languageOptions.map((language) => (
                    <option key={language} value={language}>{language}</option>
                  ))}
                </select>
              </fieldset>

              <fieldset className="mb-3 break-inside-avoid border-t border-white/[0.08] pt-3">
                <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Publication year</legend>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1000}
                    max={3000}
                    value={yearFrom}
                    onChange={(event) => setYearFrom(event.target.value)}
                    placeholder="From"
                    aria-label="Published from year"
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#08162b] px-2 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-blue-400/70 focus:outline-none"
                  />
                  <span aria-hidden="true" className="text-slate-600">–</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1000}
                    max={3000}
                    value={yearTo}
                    onChange={(event) => setYearTo(event.target.value)}
                    placeholder="To"
                    aria-label="Published to year"
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#08162b] px-2 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-blue-400/70 focus:outline-none"
                  />
                </div>
              </fieldset>

              <fieldset className="mb-3 break-inside-avoid border-t border-white/[0.08] pt-3">
                <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Format / availability</legend>
                <select
                  aria-label="Format or availability"
                  value={formatFilter}
                  onChange={(event) => setFormatFilter(event.target.value as typeof formatFilter)}
                  className="w-full rounded-lg border border-white/10 bg-[#08162b] px-2 py-1.5 text-xs text-slate-200 focus:border-blue-400/70 focus:outline-none"
                >
                  <option value="all">All formats</option>
                  <option value="readit">Read in ReadIt</option>
                  <option value="readaloud">Read-aloud available</option>
                  <option value="external">Catalog only (metadata)</option>
                </select>
              </fieldset>

              <fieldset className="mb-3 break-inside-avoid border-t border-white/[0.08] pt-3">
                <legend className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Sort</legend>
                <div className="space-y-0.5">
                  {([
                    ["relevance", "Relevance"],
                    ["newest", "Newest"],
                    ["popular", "Most popular"],
                  ] as const).map(([value, label]) => (
                    <label key={value} className={`flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition hover:bg-white/[0.05] ${sortMode === value ? "font-semibold text-blue-200" : "text-slate-300"}`}>
                      <input type="radio" name="sort" checked={sortMode === value} onChange={() => setSortMode(value)} className="h-3.5 w-3.5 accent-blue-500" />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              </div>
            </aside>

            <section aria-labelledby="books-heading">
              <h2 id="books-heading" className="sr-only">
                {tab === "isbn" ? "ISBN results in ReadIt" : appliedQuery ? "Books in ReadIt" : "Books"}
              </h2>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-400">
                    Sort by
                    <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)} className="rounded-xl border border-white/10 bg-[#08162b] px-3.5 py-2.5 text-sm text-white focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15">
                      <option value="relevance">Relevance</option>
                      <option value="newest">Newest</option>
                      <option value="popular">Most popular</option>
                    </select>
                  </label>
                  {selectedSection !== "all" && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-200">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                      {sectionLabels[selectedSection] ?? selectedSection}
                    </span>
                  )}
                  {selectedAuthor !== "all" && (
                    <span className="inline-flex max-w-[180px] items-center gap-1.5 rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-200">
                      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
                      <span className="truncate">{selectedAuthor}</span>
                    </span>
                  )}
                  {selectedSubject !== "all" && (
                    <span className="inline-flex max-w-[200px] items-center gap-1.5 rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-200">
                      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
                      <span className="truncate">{selectedSubject}</span>
                    </span>
                  )}
                  {languageFilter !== "all" && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-200">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                      {languageFilter}
                    </span>
                  )}
                  {(hasYearFrom || hasYearTo) && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-200">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                      {hasYearFrom ? yearFromNumber : "Any"}–{hasYearTo ? yearToNumber : "Any"}
                    </span>
                  )}
                  {formatFilter !== "all" && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-200">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                      {formatFilter === "readaloud" ? "Read-aloud available" : formatFilter === "readit" ? "Read in ReadIt" : "Catalog only"}
                    </span>
                  )}
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
                    >
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M6 6l12 12M18 6 6 18" />
                      </svg>
                      Clear filters
                    </button>
                  )}
                </div>
                <span aria-hidden="true" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-400/30 bg-blue-500/10 text-blue-200">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                    <rect x="4" y="4" width="6.5" height="6.5" rx="1.2" />
                    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" />
                    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" />
                    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" />
                  </svg>
                </span>
              </div>

              {loading ? (
                <p role="status" className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-[#0b1b32]/60 p-6 text-center text-sm text-slate-400 backdrop-blur">
                  <span aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-2 border-blue-400/25 border-t-blue-400" />
                  <span>Loading books...</span>
                </p>
              ) : filteredBooks.length === 0 ? (
                <p className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
                  <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-slate-400 ring-1 ring-white/10">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" />
                      <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5Z" />
                    </svg>
                  </span>
                  <span>
                    {tab === "isbn"
                      ? `No ReadIt book matches ISBN ${appliedQuery || "entered"}.`
                      : "No ReadIt books match these filters."}
                  </span>
                  <Link href="/upload" className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-blue-200 transition hover:bg-white/[0.08] hover:text-white">
                    Add a book manually
                  </Link>
                </p>
              ) : (
                <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {filteredBooks.map((book) => {
                    const externalRecord = book.source_type === "external_catalog";
                    const topRated = Number(book.rating_avg) >= 4.5 && Number(book.rating_count) > 0;
                    const badgeLabel = book.demo ? "Sample" : externalRecord ? "Catalog" : topRated ? "Top rated" : "ReadIt";
                    const badgeTone = book.demo
                      ? "border-emerald-400/40 bg-emerald-500 text-white"
                      : externalRecord
                        ? "border-blue-400/40 bg-blue-500 text-white"
                        : topRated
                          ? "border-orange-400/40 bg-orange-500 text-white"
                          : "border-blue-400/40 bg-blue-500 text-white";
                    return (
                      <li key={book.id} className="group flex gap-3 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-3 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur transition hover:-translate-y-0.5 hover:border-blue-400/40">
                        <div className="relative w-[30%] min-w-[82px] max-w-[108px] shrink-0 self-start">
                          <Link href={`/works/${book.id}`} aria-label={`View ${book.title}`} className="block">
                            <BookCover book={book} />
                          </Link>
                          <span aria-hidden="true" className={`absolute right-1 top-1 max-w-[calc(100%_-_8px)] truncate rounded-full border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide shadow-[0_6px_16px_-6px_rgba(2,8,23,0.9)] ${badgeTone}`}>
                            {badgeLabel}
                          </span>
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <h3 className="line-clamp-2 text-sm font-bold leading-snug text-slate-100">
                            <Link href={`/works/${book.id}`} className="transition hover:text-blue-300">{book.title}</Link>
                          </h3>
                          {book.author_display && (
                            <button type="button" onClick={() => openAuthor(book.author_display ?? "")}
                              className="mt-1 block max-w-full truncate text-left text-xs text-slate-400 transition hover:text-blue-300 hover:underline">
                              by {book.author_display}
                            </button>
                          )}
                          <div className="mt-1.5 flex items-center gap-1 text-xs text-amber-400" aria-label={`Rated ${Number(book.rating_avg).toFixed(1)} out of 5`}>
                            <span aria-hidden="true">★</span>
                            <span className="font-semibold text-white">{Number(book.rating_avg).toFixed(1)}</span>
                            <span className="text-slate-500">({formatCompactCount(book.rating_count)})</span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-semibold uppercase tracking-wide text-blue-300">
                            <span>
                              {sectionLabels[book.section ?? ""] ?? (book.demo ? "Sample book" : externalRecord ? "Global catalog" : "Book")}
                            </span>
                            {book.published_year && (
                              <span className="font-medium normal-case tracking-normal text-slate-500">{book.published_year}</span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
                              </svg>
                              {formatCompactCount(book.like_count)} likes
                            </span>
                            {book.tts_allowed && (
                              <span className="inline-flex items-center gap-1">
                                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M5 10v4h3l4 3V7l-4 3H5Z" />
                                  <path d="M16 9.5a4 4 0 0 1 0 5" />
                                </svg>
                                Read-aloud
                              </span>
                            )}
                          </div>
                          <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                            <Link href={`/works/${book.id}`}
                              className="inline-flex min-w-0 flex-1 items-center justify-center rounded-lg bg-gradient-to-r from-blue-600 to-blue-500 px-2.5 py-2 text-[11px] font-semibold text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400">
                              Read Preview
                            </Link>
                            {!book.demo && (userId ? (
                              savedWorkIds.has(book.id) ? (
                                <Link
                                  href="/me"
                                  title="Open My Library"
                                  className="inline-flex items-center justify-center rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-2 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/15"
                                >
                                  In Library
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void addLocalBookToLibrary(book)}
                                  disabled={savingWorkId === book.id}
                                  className="inline-flex items-center justify-center rounded-lg bg-gradient-to-r from-orange-600 to-orange-500 px-2.5 py-2 text-[11px] font-semibold text-white shadow-[0_14px_34px_-14px_rgba(249,115,22,0.8)] transition hover:from-orange-500 hover:to-orange-400 disabled:opacity-50"
                                >
                                  {savingWorkId === book.id ? "Adding..." : "Add to Library"}
                                </button>
                              )
                            ) : (
                              <Link
                                href={`/login?next=${encodeURIComponent("/search")}`}
                                className="inline-flex items-center justify-center rounded-lg bg-gradient-to-r from-orange-600 to-orange-500 px-2.5 py-2 text-[11px] font-semibold text-white shadow-[0_14px_34px_-14px_rgba(249,115,22,0.8)] transition hover:from-orange-500 hover:to-orange-400"
                              >
                                Add to Library
                              </Link>
                            ))}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {appliedQuery && (
                <section aria-labelledby="global-books-heading" className="mt-8 border-t border-white/10 pt-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 id="global-books-heading" className="text-lg font-bold tracking-tight text-slate-100 sm:text-xl">Global book catalog</h2>
                      <p className="mt-1 text-sm text-slate-400">
                        {externalLoading
                          ? "Searching the global catalog..."
                          : `${visibleExternalBooks.length} result${visibleExternalBooks.length === 1 ? "" : "s"} from ${externalSourceLabel}`}
                      </p>
                    </div>
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-300">
                      Metadata only
                    </span>
                  </div>

                  {externalLoading ? (
                    <p role="status" className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-[#0b1b32]/60 p-8 text-center text-sm text-slate-400 backdrop-blur">
                      <span aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-2 border-blue-400/25 border-t-blue-400" />
                      <span>Searching Open Library and Google Books...</span>
                    </p>
                  ) : externalError ? (
                    <p className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-rose-400/20 bg-rose-500/[0.06] p-8 text-center text-sm text-rose-200/90">
                      <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/10 text-rose-200 ring-1 ring-rose-400/20">
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="9" />
                          <path d="M12 8v4.5M12 16h.01" />
                        </svg>
                      </span>
                      <span>Global results could not be loaded right now. ReadIt results are still shown above.</span>
                    </p>
                  ) : externalBooks.length === 0 ? (
                    <p className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
                      <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-slate-400 ring-1 ring-white/10">
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                          <circle cx="10.8" cy="10.8" r="6.8" />
                          <path d="m16 16 4.2 4.2" />
                        </svg>
                      </span>
                      <span>No global matches for “{appliedQuery}”. Try another title, author, or ISBN, or add a book manually.</span>
                      <Link href="/upload" className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-blue-200 transition hover:bg-white/[0.08] hover:text-white">
                        Add a book manually
                      </Link>
                    </p>
                  ) : visibleExternalBooks.length === 0 ? (
                    <p className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
                      <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-slate-400 ring-1 ring-white/10">
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12.5 9.5 17 19 7.5" />
                        </svg>
                      </span>
                      <span>Every matching global result is already in ReadIt.</span>
                    </p>
                  ) : (
                    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {visibleExternalBooks.map((book) => {
                        const key = externalBookKey(book);
                        const authorText = book.authors.map((author) => author.name).join(", ");
                        return (
                          <li key={key} className="group flex gap-3 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-3 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur transition hover:-translate-y-0.5 hover:border-blue-400/40">
                            <div className="relative w-[30%] min-w-[82px] max-w-[104px] shrink-0 self-start">
                              <ExternalBookCover book={book} />
                            </div>
                            <div className="flex min-w-0 flex-1 flex-col">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded-full border border-blue-400/25 bg-blue-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-blue-200">
                                  {sourceLabels[book.source] ?? book.source}
                                </span>
                                {book.in_readit && (
                                  <span className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-200">
                                    In ReadIt
                                  </span>
                                )}
                              </div>
                              <h3 className="mt-1.5 line-clamp-2 text-sm font-bold leading-snug text-slate-100">{book.title}</h3>
                              {authorText && (
                                <p className="mt-1 line-clamp-1 text-[11px] text-slate-400">
                                  by {book.authors.map((author, index) => (
                                    <span key={`${author.source}:${author.name}:${index}`}>
                                      {index > 0 ? ", " : ""}
                                      <Link href={externalAuthorPath(author)} className="transition hover:text-blue-300 hover:underline">
                                        {author.name}
                                      </Link>
                                    </span>
                                  ))}
                                </p>
                              )}
                              <p className="mt-1 text-[11px] text-slate-500">
                                {[book.published_year, book.publisher, book.format, book.page_count ? `${book.page_count} pages` : null]
                                  .filter(Boolean)
                                  .join(" · ") || "Book metadata"}
                              </p>
                              {book.isbn_13 && <p className="mt-1 text-[10px] text-slate-500">ISBN {book.isbn_13}</p>}
                              {book.description && (
                                <p className="mt-1.5 line-clamp-2 text-[11px] leading-4 text-slate-300">{book.description}</p>
                              )}
                              <div className="mt-auto flex flex-wrap gap-2 pt-3">
                                {book.in_readit && book.work_id ? (
                                  <Link href={`/works/${book.work_id}`} className="rounded-lg bg-gradient-to-r from-blue-600 to-blue-500 px-2.5 py-2 text-[11px] font-semibold text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400">
                                    View in ReadIt
                                  </Link>
                                ) : userId ? (
                                  <button
                                    type="button"
                                    onClick={() => setPendingImport(book)}
                                    className="rounded-lg bg-gradient-to-r from-orange-600 to-orange-500 px-2.5 py-2 text-[11px] font-semibold text-white shadow-[0_14px_34px_-14px_rgba(249,115,22,0.8)] transition hover:from-orange-500 hover:to-orange-400 disabled:opacity-50"
                                  >
                                    Add to ReadIt
                                  </button>
                                ) : (
                                  <Link href={`/login?next=${encodeURIComponent("/search")}`} className="rounded-lg bg-gradient-to-r from-orange-600 to-orange-500 px-2.5 py-2 text-[11px] font-semibold text-white shadow-[0_14px_34px_-14px_rgba(249,115,22,0.8)] transition hover:from-orange-500 hover:to-orange-400">
                                    Sign in to add
                                  </Link>
                                )}
                                {book.external_url && (
                                  <a
                                    href={book.external_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
                                  >
                                    View source
                                  </a>
                                )}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}
            </section>
          </div>
        ) : (
          <div className="space-y-8">
            <section aria-labelledby="authors-heading">
              <div className="mb-4">
                <h2 id="authors-heading" className="text-lg font-bold tracking-tight text-slate-100 sm:text-xl">ReadIt book authors</h2>
                <p className="mt-1 text-sm text-slate-400">
                  {loading ? "Loading authors..." : `${authors.length} author${authors.length === 1 ? "" : "s"}`}
                  {appliedQuery && ` matching “${appliedQuery}”`}
                </p>
              </div>
              {loading ? (
                <p role="status" className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-[#0b1b32]/60 p-8 text-center text-sm text-slate-400 backdrop-blur">
                  <span aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-2 border-blue-400/25 border-t-blue-400" />
                  <span>Loading authors...</span>
                </p>
              ) : authors.length === 0 ? (
                <p className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
                  <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-slate-400 ring-1 ring-white/10">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="8" r="3.5" />
                      <path d="M5 20a7 7 0 0 1 14 0" />
                    </svg>
                  </span>
                  <span>No ReadIt book authors found.</span>
                </p>
              ) : (
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {authors.map((author) => (
                    <li key={author.name} className="rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur transition hover:border-blue-400/30">
                      <h3 className="text-lg font-bold text-slate-100">{author.name}</h3>
                      <p className="mt-1 text-sm text-slate-400">{author.books.length} book{author.books.length === 1 ? "" : "s"}</p>
                      <ul className="mt-3 space-y-2 border-t border-white/[0.08] pt-3">
                        {author.books.slice(0, 4).map((book) => (
                          <li key={book.id}>
                            {book.demo ? (
                              <span className="text-sm text-slate-300">{book.title}</span>
                            ) : (
                              <Link href={`/works/${book.id}`} className="text-sm text-blue-300 transition hover:text-blue-200 hover:underline">{book.title}</Link>
                            )}
                          </li>
                        ))}
                      </ul>
                      <button type="button" onClick={() => showBooks(author.name)}
                        className="mt-4 text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
                        Browse books by author
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {appliedQuery && (
              <section aria-labelledby="global-authors-heading" className="border-t border-white/10 pt-8">
                <div className="mb-4">
                  <h2 id="global-authors-heading" className="text-lg font-bold tracking-tight text-slate-100 sm:text-xl">Global author catalog</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {externalLoading
                      ? "Searching the global catalog..."
                      : `${visibleExternalAuthors.length} author${visibleExternalAuthors.length === 1 ? "" : "s"} from ${externalSourceLabel}`}
                  </p>
                </div>

                {externalLoading ? (
                  <p role="status" className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-[#0b1b32]/60 p-8 text-center text-sm text-slate-400 backdrop-blur">
                    <span aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-2 border-blue-400/25 border-t-blue-400" />
                    <span>Searching Open Library and Google Books...</span>
                  </p>
                ) : externalError ? (
                  <p className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-rose-400/20 bg-rose-500/[0.06] p-8 text-center text-sm text-rose-200/90">
                    <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/10 text-rose-200 ring-1 ring-rose-400/20">
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 8v4.5M12 16h.01" />
                      </svg>
                    </span>
                    <span>Global author results could not be loaded right now.</span>
                  </p>
                ) : externalAuthors.length === 0 ? (
                  <p className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
                    <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-slate-400 ring-1 ring-white/10">
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="8" r="3.5" />
                        <path d="M5 20a7 7 0 0 1 14 0" />
                      </svg>
                    </span>
                    <span>No global authors found for “{appliedQuery}”.</span>
                  </p>
                ) : visibleExternalAuthors.length === 0 ? (
                  <p className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
                    <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-slate-400 ring-1 ring-white/10">
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5 9.5 17 19 7.5" />
                      </svg>
                    </span>
                    <span>Every matching global author is already represented in ReadIt.</span>
                  </p>
                ) : (
                  <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleExternalAuthors.map((author) => (
                      <li key={`${author.source}:${author.external_id ?? author.name}`} className="rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur transition hover:border-blue-400/30">
                        <div className="flex items-center gap-3">
                          <ExternalAuthorAvatar author={author} />
                          <div className="min-w-0">
                            <h3 className="truncate text-lg font-bold text-slate-100">{author.name}</h3>
                            <p className="truncate text-xs text-slate-500">
                              {sourceLabels[author.source] ?? author.source}
                              {author.birth_date ? ` · ${author.birth_date}` : ""}
                            </p>
                          </div>
                        </div>
                        {author.top_work && (
                          <p className="mt-3 text-sm text-slate-400">
                            Known for <span className="font-medium text-slate-100">{author.top_work}</span>
                          </p>
                        )}
                        <p className="mt-1 text-xs text-slate-500">
                          {author.work_count ? `${author.work_count} work${author.work_count === 1 ? "" : "s"}` : "Author record"}
                        </p>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <Link href={externalAuthorPath(author)}
                            className="rounded-lg bg-gradient-to-r from-blue-600 to-blue-500 px-3 py-2 text-xs font-semibold text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400">
                            View author profile
                          </Link>
                          <button type="button" onClick={() => showBooks(author.name)}
                            className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white">
                            Browse books
                          </button>
                          {author.external_url && (
                            <a href={author.external_url} target="_blank" rel="noopener noreferrer"
                              className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white">
                              Open source
                            </a>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            <section aria-labelledby="profiles-heading">
              <div className="mb-4">
                <h2 id="profiles-heading" className="text-lg font-bold tracking-tight text-slate-100 sm:text-xl">ReadIt accounts</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Search by username or display name to find readers and authors.
                </p>
              </div>
              {loading ? (
                <p role="status" className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-[#0b1b32]/60 p-8 text-center text-sm text-slate-400 backdrop-blur">
                  <span aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-2 border-blue-400/25 border-t-blue-400" />
                  <span>Searching public profiles...</span>
                </p>
              ) : !appliedQuery ? (
                <p className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
                  <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-slate-400 ring-1 ring-white/10">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                      <circle cx="10.8" cy="10.8" r="6.8" />
                      <path d="m16 16 4.2 4.2" />
                    </svg>
                  </span>
                  <span>Enter a username or display name above to find a public profile.</span>
                </p>
              ) : accounts.length === 0 ? (
                <p className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
                  <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.04] text-slate-400 ring-1 ring-white/10">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="8" r="3.5" />
                      <path d="M5 20a7 7 0 0 1 14 0" />
                    </svg>
                  </span>
                  <span>No public profiles found for “{appliedQuery}”.</span>
                </p>
              ) : (
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {accounts.map((account) => {
                    const name = account.display_name?.trim() || account.username;
                    return (
                      <li key={account.user_id} className="flex flex-col rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)] backdrop-blur transition hover:border-blue-400/30">
                        <div className="flex items-center gap-3">
                          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 font-bold text-white ring-1 ring-white/10">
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
                            <h3 className="truncate font-bold text-slate-100">{name}</h3>
                            <p className="truncate text-sm text-slate-400">@{account.username}</p>
                          </div>
                        </div>
                        {account.bio && <p className="mt-3 line-clamp-2 text-sm text-slate-300">{account.bio}</p>}
                        <Link
                          href={`/u/${encodeURIComponent(account.username)}`}
                          className="mt-4 rounded-lg bg-gradient-to-r from-blue-600 to-blue-500 px-3 py-2 text-center text-sm font-semibold text-white shadow-[0_14px_34px_-14px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400"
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

      {pendingImport && (() => {
        const key = externalBookKey(pendingImport);
        const publishing = importingKey === key;
        const authorText = pendingImport.authors.map((author) => author.name).join(", ");
        return (
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-import-title"
          >
            <button
              type="button"
              aria-label="Close add book confirmation"
              onClick={() => { if (!publishing) setPendingImport(null); }}
              className="absolute inset-0 h-full w-full cursor-default"
            />
            <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#0b1b32] p-5 shadow-[0_40px_100px_-30px_rgba(0,0,0,0.95)] sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">Confirm book</p>
                  <h2 id="confirm-import-title" className="mt-1 text-xl font-bold text-white">Add to ReadIt?</h2>
                </div>
                <button
                  type="button"
                  onClick={() => { if (!publishing) setPendingImport(null); }}
                  disabled={publishing}
                  aria-label="Close"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-50"
                >
                  ✕
                </button>
              </div>

              <div className="mt-5 flex gap-4">
                <div className="relative w-28 shrink-0 self-start">
                  <ExternalBookCover book={pendingImport} />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold leading-snug text-white">{pendingImport.title}</h3>
                  {authorText && <p className="mt-1 text-sm text-slate-400">by {authorText}</p>}
                  <p className="mt-2 text-xs text-slate-500">
                    {[pendingImport.published_year, pendingImport.publisher, pendingImport.page_count ? `${pendingImport.page_count} pages` : null]
                      .filter(Boolean)
                      .join(" · ") || "Publication details not provided"}
                  </p>
                  {(pendingImport.isbn_13 || pendingImport.isbn_10) && (
                    <p className="mt-1 text-xs text-slate-500">ISBN {pendingImport.isbn_13 ?? pendingImport.isbn_10}</p>
                  )}
                  <p className="mt-2 inline-flex rounded-full border border-blue-400/25 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-200">
                    Source: {sourceLabels[pendingImport.source] ?? pendingImport.source}
                  </p>
                </div>
              </div>

              <p className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs leading-5 text-slate-300">
                ReadIt will add the book record and cover preview to its catalog for you. It will not be placed on a library shelf automatically. The full book text is not stored, and other global search results remain only in the external catalog unless someone adds them.
              </p>

              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  disabled={publishing}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void importBook(pendingImport)}
                  disabled={publishing}
                  className="rounded-xl bg-gradient-to-r from-orange-600 to-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_16px_36px_-16px_rgba(249,115,22,0.9)] transition hover:from-orange-500 hover:to-orange-400 disabled:opacity-50"
                >
                  {publishing ? "Adding..." : "Add to ReadIt"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </main>
  );
}
