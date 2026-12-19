import { createClient } from "@supabase/supabase-js";
import type { ExternalAuthorResult, ExternalBook } from "../../../lib/bookCatalogTypes";
import { externalBookKey } from "../../../lib/bookCatalogTypes";
import { readSearchCache, writeSearchCache, type SearchKind } from "../../../lib/bookSearchCache";
import {
  searchGoogleBooks,
  searchGoogleBooksAuthors,
  searchOpenLibraryAuthors,
  searchOpenLibraryBooks,
} from "../../../lib/bookSources";

type WorkMatchRow = {
  id: string;
  external_source: string | null;
  external_id: string | null;
  isbn_10: string | null;
  isbn_13: string | null;
};

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function findExistingWorks(books: ExternalBook[]) {
  const matches = new Map<string, string>();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey || books.length === 0) return matches;

  const filters: string[] = [];
  for (const book of books) {
    filters.push(`and(external_source.eq.${book.source},external_id.eq.${book.external_id})`);
    if (book.isbn_13) filters.push(`isbn_13.eq.${book.isbn_13}`);
    if (book.isbn_10) filters.push(`isbn_10.eq.${book.isbn_10}`);
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const { data, error } = await supabase
      .from("works")
      .select("id, external_source, external_id, isbn_10, isbn_13")
      .eq("status", "published")
      .eq("visibility", "published")
      .or(filters.join(","));

    if (error) {
      console.error("Could not check whether external books are in ReadIt:", error.message);
      return matches;
    }

    const rows = (data ?? []) as WorkMatchRow[];
    for (const book of books) {
      const match = rows.find((row) =>
        (row.external_source === book.source && row.external_id === book.external_id)
        || (book.isbn_13 && row.isbn_13 === book.isbn_13)
        || (book.isbn_10 && row.isbn_10 === book.isbn_10));
      if (match) matches.set(externalBookKey(book), match.id);
    }
  } catch (error) {
    console.error("Could not check whether external books are in ReadIt:", error);
  }

  return matches;
}

async function findBooks(query: string, limit: number) {
  try {
    const books = await searchOpenLibraryBooks(query, limit);
    if (books.length > 0) return { items: books, source: "openlibrary" };
  } catch (error) {
    console.error("Open Library book search failed:", error);
  }

  try {
    const books = await searchGoogleBooks(query, limit);
    return { items: books, source: "googlebooks" };
  } catch (error) {
    console.error("Google Books search failed:", error);
    throw error;
  }
}

async function findAuthors(query: string, limit: number) {
  try {
    const authors = await searchOpenLibraryAuthors(query, limit);
    if (authors.length > 0) return { items: authors, source: "openlibrary" };
  } catch (error) {
    console.error("Open Library author search failed:", error);
  }

  try {
    const authors = await searchGoogleBooksAuthors(query, limit);
    return { items: authors, source: "googlebooks" };
  } catch (error) {
    console.error("Google Books author search failed:", error);
    throw error;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") ?? "").trim().replace(/\s+/g, " ");
  const kind: SearchKind = url.searchParams.get("type") === "authors" ? "authors" : "books";
  const requestedLimit = Number.parseInt(url.searchParams.get("limit") ?? "20", 10);
  const limit = Number.isFinite(requestedLimit) ? Math.min(20, Math.max(1, requestedLimit)) : 20;

  if (query.length < 2) {
    return jsonResponse({ error: "Enter at least 2 characters to search." }, 400);
  }
  if (query.length > 120) {
    return jsonResponse({ error: "Search terms must be 120 characters or fewer." }, 400);
  }

  const cached = await readSearchCache(kind, query, limit);
  if (cached) {
    if (kind === "books") {
      const books = (cached.payload.books ?? []) as ExternalBook[];
      const existingWorks = await findExistingWorks(books);
      return jsonResponse({
        books: books.map((book) => ({
          ...book,
          in_readit: existingWorks.has(externalBookKey(book)),
          work_id: existingWorks.get(externalBookKey(book)) ?? null,
        })),
        authors: [],
        source: cached.source,
        cached: true,
      });
    }

    return jsonResponse({
      books: [],
      authors: (cached.payload.authors ?? []) as ExternalAuthorResult[],
      source: cached.source,
      cached: true,
    });
  }

  try {
    if (kind === "books") {
      const result = await findBooks(query, limit);
      await writeSearchCache(kind, query, limit, { books: result.items as ExternalBook[] }, result.source);
      const existingWorks = await findExistingWorks(result.items as ExternalBook[]);
      return jsonResponse({
        books: (result.items as ExternalBook[]).map((book) => ({
          ...book,
          in_readit: existingWorks.has(externalBookKey(book)),
          work_id: existingWorks.get(externalBookKey(book)) ?? null,
        })),
        authors: [],
        source: result.source,
        cached: false,
      });
    }

    const result = await findAuthors(query, limit);
    await writeSearchCache(kind, query, limit, { authors: result.items as ExternalAuthorResult[] }, result.source);
    return jsonResponse({
      books: [],
      authors: result.items as ExternalAuthorResult[],
      source: result.source,
      cached: false,
    });
  } catch (error) {
    console.error("Global book catalog search failed:", error);
    return jsonResponse({
      error: "The global book catalog is temporarily unavailable. Please try again.",
    }, 502);
  }
}
