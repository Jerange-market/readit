import type {
  ExternalAuthor,
  ExternalAuthorDetail,
  ExternalAuthorResult,
  ExternalAuthorWork,
  ExternalBook,
  ExternalBookSource,
  ExternalEdition,
} from "./bookCatalogTypes";
import { isExternalBookSource } from "./bookCatalogTypes";

const OPEN_LIBRARY_USER_AGENT = `ReadIt/1.0 (book catalog search; ${process.env.OPEN_LIBRARY_CONTACT_URL ?? "https://readit.app"})`;
const DEFAULT_TIMEOUT_MS = 7000;
const DEFAULT_REVALIDATE_SECONDS = 60 * 60 * 24;
const CANONICAL_REVALIDATE_SECONDS = 60 * 60;
const AUTHOR_REVALIDATE_SECONDS = 60 * 60 * 24;
const MAX_TITLE_LENGTH = 300;
const MAX_AUTHOR_NAME_LENGTH = 200;
const EXTERNAL_ID_PATTERN = /^[A-Za-z0-9_-]{1,120}$/;

type FetchJsonOptions = {
  revalidate?: number;
  timeoutMs?: number;
};

type OpenLibrarySearchDoc = {
  key?: string;
  title?: string;
  subtitle?: string;
  author_name?: string[];
  author_key?: string[];
  first_publish_year?: number;
  cover_i?: number;
  cover_edition_key?: string;
  isbn?: string[];
  publisher?: string[];
  number_of_pages_median?: number;
  language?: string[];
  subject?: string[];
  format?: string[];
  first_sentence?: string[] | string;
  ratings_count?: number;
  ratings_average?: number;
  edition_count?: number;
};

type OpenLibrarySearchResponse = {
  docs?: OpenLibrarySearchDoc[];
};

type OpenLibraryAuthorDoc = {
  key?: string;
  name?: string;
  birth_date?: string;
  death_date?: string;
  bio?: string | { value?: string };
  top_work?: string;
  work_count?: number;
  subject?: string[];
  photos?: number[];
  links?: Array<{ url?: string; title?: string }>;
  wikipedia?: string;
  remote_ids?: Record<string, string>;
};

type OpenLibraryAuthorWorksResponse = {
  entries?: Array<{
    key?: string;
    title?: string;
    first_publish_year?: number;
    first_publish_date?: string;
    covers?: number[];
  }>;
};

type WikidataAuthorInfo = {
  wikidata_id: string | null;
  bio: string | null;
  photo_url: string | null;
  website: string | null;
  birth_date: string | null;
  death_date: string | null;
};

type OpenLibraryAuthorSearchResponse = {
  docs?: OpenLibraryAuthorDoc[];
};

type OpenLibraryWork = {
  title?: string;
  subtitle?: string;
  description?: string | { value?: string };
  covers?: number[];
  subjects?: string[];
  first_publish_date?: string;
  authors?: Array<{ author?: { key?: string } }>;
};

type OpenLibraryEdition = {
  key?: string;
  title?: string;
  subtitle?: string;
  publishers?: string[];
  publish_date?: string;
  number_of_pages?: number;
  isbn_10?: string[];
  isbn_13?: string[];
  covers?: number[];
  languages?: Array<{ key?: string }>;
  physical_format?: string;
  format?: string;
};

type OpenLibraryEditionsResponse = {
  entries?: OpenLibraryEdition[];
};

type GoogleBooksVolume = {
  id?: string;
  volumeInfo?: {
    title?: string;
    subtitle?: string;
    authors?: string[];
    publishedDate?: string;
    publisher?: string;
    description?: string;
    pageCount?: number;
    categories?: string[];
    language?: string;
    industryIdentifiers?: Array<{ type?: string; identifier?: string }>;
    imageLinks?: {
      smallThumbnail?: string;
      thumbnail?: string;
    };
    infoLink?: string;
    previewLink?: string;
    printType?: string;
    averageRating?: number;
    ratingsCount?: number;
  };
};

type GoogleBooksResponse = {
  items?: GoogleBooksVolume[];
};

const languageNames: Record<string, string> = {
  en: "English",
  eng: "English",
  es: "Spanish",
  spa: "Spanish",
  fr: "French",
  fre: "French",
  fra: "French",
  de: "German",
  ger: "German",
  deu: "German",
  it: "Italian",
  ita: "Italian",
  pt: "Portuguese",
  por: "Portuguese",
  nl: "Dutch",
  dut: "Dutch",
  nld: "Dutch",
  ar: "Arabic",
  ara: "Arabic",
  hi: "Hindi",
  hin: "Hindi",
  ja: "Japanese",
  jpn: "Japanese",
  ko: "Korean",
  kor: "Korean",
  ru: "Russian",
  rus: "Russian",
  zh: "Chinese",
  zho: "Chinese",
  chi: "Chinese",
};

async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": OPEN_LIBRARY_USER_AGENT,
    },
    cache: "force-cache",
    next: { revalidate: options.revalidate ?? DEFAULT_REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`External catalog request failed with status ${response.status}.`);
  }

  return response.json() as Promise<T>;
}

function cleanText(value: string | null | undefined) {
  if (!value) return null;
  const cleaned = value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || null;
}

function safeHttpUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function isValidExternalId(value: string | null | undefined): value is string {
  return Boolean(value && EXTERNAL_ID_PATTERN.test(value));
}

function normalizeLanguage(value: string | null | undefined) {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return languageNames[normalized] ?? value.trim();
}

function parseYear(value: string | number | null | undefined) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (!value) return null;
  const match = String(value).match(/\b(\d{3,4})\b/);
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 0 && year <= 3000 ? year : null;
}

function pickIsbns(values: string[] | undefined) {
  const compact = (values ?? [])
    .map((value) => value.replace(/[^0-9Xx]/g, "").toUpperCase())
    .filter(Boolean);
  return {
    isbn_13: compact.find((value) => /^\d{13}$/.test(value)) ?? null,
    isbn_10: compact.find((value) => /^\d{9}[\dX]$/.test(value)) ?? null,
  };
}

function cleanSubjects(values: string[] | undefined) {
  return [...new Set((values ?? [])
    .map((value) => cleanText(value))
    .filter((value): value is string => Boolean(value)))]
    .slice(0, 12);
}

function openLibraryCover(coverId: number | undefined, isbn13: string | null, isbn10: string | null) {
  if (coverId && coverId > 0) {
    return `https://covers.openlibrary.org/b/id/${coverId}-M.jpg?default=false`;
  }
  const isbn = isbn13 ?? isbn10;
  return isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` : null;
}

function openLibraryPhoto(olid: string | null) {
  return olid ? `https://covers.openlibrary.org/a/olid/${olid}-M.jpg?default=false` : null;
}

function openLibraryPhotoById(photoId: number | undefined) {
  return photoId && photoId > 0
    ? `https://covers.openlibrary.org/a/id/${photoId}-M.jpg?default=false`
    : null;
}

function selectOpenLibraryEdition(entries: OpenLibraryEdition[] | undefined, workYear: number | null) {
  const allEntries = entries ?? [];
  const entriesWithData = allEntries.filter((entry) =>
    (entry.isbn_13?.length ?? 0) > 0
    || (entry.isbn_10?.length ?? 0) > 0
    || (entry.covers?.some((id) => id > 0) ?? false));
  if (entriesWithData.length === 0) return allEntries[0];

  return entriesWithData
    .map((entry, index) => {
      const year = parseYear(entry.publish_date);
      const distance = workYear !== null && year !== null
        ? Math.abs(year - workYear)
        : Number.MAX_SAFE_INTEGER;
      const completeness = (entry.isbn_13?.length ? 1 : 0)
        + (entry.isbn_10?.length ? 1 : 0)
        + (entry.covers?.some((id) => id > 0) ? 1 : 0)
        + (entry.number_of_pages && entry.number_of_pages > 0 ? 1 : 0)
        + (entry.publishers?.length ? 1 : 0)
        + (entry.languages?.length ? 1 : 0);
      return { entry, index, year, distance, completeness };
    })
    .sort((a, b) => {
      if (a.distance !== b.distance) return a.distance - b.distance;
      if (a.year !== b.year) {
        if (a.year === null) return 1;
        if (b.year === null) return -1;
        return a.year - b.year;
      }
      if (a.completeness !== b.completeness) return b.completeness - a.completeness;
      return a.index - b.index;
    })[0].entry;
}

function normalizeOpenLibraryId(key: string, type: "works" | "authors") {
  return key.replace(new RegExp(`^/${type}/`), "");
}

function normalizeOpenLibraryBook(doc: OpenLibrarySearchDoc): ExternalBook | null {
  const title = cleanText(doc.title)?.slice(0, MAX_TITLE_LENGTH) ?? null;
  const key = doc.key?.trim();
  if (!title || !key) return null;

  const externalId = normalizeOpenLibraryId(key, "works");
  if (!isValidExternalId(externalId)) return null;

  const isbns = pickIsbns(doc.isbn);
  const authors: ExternalAuthor[] = (doc.author_name ?? [])
    .map((name, index): ExternalAuthor | null => {
      const cleanedName = cleanText(name)?.slice(0, MAX_AUTHOR_NAME_LENGTH) ?? null;
      if (!cleanedName) return null;
      const authorKey = doc.author_key?.[index]?.trim();
      const authorExternalId = authorKey ? normalizeOpenLibraryId(authorKey, "authors") : null;
      const validAuthorExternalId = isValidExternalId(authorExternalId) ? authorExternalId : null;
      return {
        name: cleanedName,
        source: "openlibrary",
        external_id: validAuthorExternalId,
        url: validAuthorExternalId ? `https://openlibrary.org/authors/${validAuthorExternalId}` : null,
      };
    })
    .filter((author): author is ExternalAuthor => Boolean(author));

  const coverUrl = openLibraryCover(doc.cover_i, isbns.isbn_13, isbns.isbn_10);
  const externalUrl = `https://openlibrary.org/works/${externalId}`;

  return {
    source: "openlibrary",
    external_id: externalId,
    title,
    subtitle: cleanText(doc.subtitle),
    authors,
    description: cleanText(Array.isArray(doc.first_sentence) ? doc.first_sentence[0] : doc.first_sentence),
    cover_url: coverUrl,
    cover_source: coverUrl ? "Open Library" : null,
    cover_attribution: coverUrl ? externalUrl : null,
    isbn_10: isbns.isbn_10,
    isbn_13: isbns.isbn_13,
    publisher: cleanText(doc.publisher?.[0]),
    published_year: parseYear(doc.first_publish_year),
    page_count: doc.number_of_pages_median && doc.number_of_pages_median > 0 ? doc.number_of_pages_median : null,
    language: normalizeLanguage(doc.language?.[0]),
    format: cleanText(doc.format?.[0]),
    subjects: cleanSubjects(doc.subject),
    external_url: externalUrl,
    ratings_count: typeof doc.ratings_count === "number" && doc.ratings_count > 0 ? doc.ratings_count : null,
    ratings_average: typeof doc.ratings_average === "number" && doc.ratings_average > 0 ? doc.ratings_average : null,
    edition_count: typeof doc.edition_count === "number" && doc.edition_count > 0 ? doc.edition_count : null,
  };
}

function normalizeGoogleBook(volume: GoogleBooksVolume): ExternalBook | null {
  const title = cleanText(volume.volumeInfo?.title)?.slice(0, MAX_TITLE_LENGTH) ?? null;
  const externalId = volume.id?.trim();
  if (!title || !externalId || !isValidExternalId(externalId)) return null;

  const info = volume.volumeInfo ?? {};
  const rawIsbn13 = info.industryIdentifiers?.find((item) => item.type === "ISBN_13")?.identifier ?? "";
  const rawIsbn10 = info.industryIdentifiers?.find((item) => item.type === "ISBN_10")?.identifier ?? "";
  const isbn13 = rawIsbn13.replace(/[^0-9]/g, "");
  const isbn10 = rawIsbn10.replace(/[^0-9Xx]/g, "").toUpperCase();
  const thumbnail = info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail ?? null;
  const coverUrl = safeHttpUrl(thumbnail
    ? thumbnail.replace(/^http:/, "https:").replace(/&edge=curl/g, "")
    : null);
  const externalUrl = safeHttpUrl(info.infoLink)
    ?? safeHttpUrl(info.previewLink)
    ?? `https://books.google.com/books?id=${encodeURIComponent(externalId)}`;

  return {
    source: "googlebooks",
    external_id: externalId,
    title,
    subtitle: cleanText(info.subtitle),
    authors: (info.authors ?? [])
      .map((name) => cleanText(name)?.slice(0, MAX_AUTHOR_NAME_LENGTH) ?? null)
      .filter((name): name is string => Boolean(name))
      .map((name) => ({
        name,
        source: "googlebooks" as const,
        external_id: null,
        url: null,
      })),
    description: cleanText(info.description),
    cover_url: coverUrl,
    cover_source: coverUrl ? "Google Books" : null,
    cover_attribution: coverUrl ? externalUrl : null,
    isbn_10: /^\d{9}[\dX]$/.test(isbn10) ? isbn10 : null,
    isbn_13: /^\d{13}$/.test(isbn13) ? isbn13 : null,
    publisher: cleanText(info.publisher),
    published_year: parseYear(info.publishedDate),
    page_count: info.pageCount && info.pageCount > 0 ? info.pageCount : null,
    language: normalizeLanguage(info.language),
    format: cleanText(info.printType),
    subjects: cleanSubjects(info.categories),
    external_url: externalUrl,
    ratings_count: typeof info.ratingsCount === "number" && info.ratingsCount > 0 ? info.ratingsCount : null,
    ratings_average: typeof info.averageRating === "number" && info.averageRating > 0 ? info.averageRating : null,
    edition_count: null,
  };
}

export function isIsbnQuery(value: string) {
  return /^(?:\d{9}[\dXx]|\d{13})$/.test(value.replace(/[\s-]/g, ""));
}

export async function searchOpenLibraryBooks(query: string, limit: number) {
  const searchQuery = isIsbnQuery(query)
    ? `isbn:${query.replace(/[\s-]/g, "").toUpperCase()}`
    : query;
  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("q", searchQuery);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set(
    "fields",
    "key,title,subtitle,author_name,author_key,first_publish_year,cover_i,isbn,publisher,number_of_pages_median,language,subject,format,first_sentence,ratings_count,ratings_average,edition_count",
  );

  const data = await fetchJson<OpenLibrarySearchResponse>(url.toString());
  return (data.docs ?? [])
    .map(normalizeOpenLibraryBook)
    .filter((book): book is ExternalBook => Boolean(book));
}

export async function searchGoogleBooks(query: string, limit: number) {
  const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim();
  const url = new URL("https://www.googleapis.com/books/v1/volumes");
  url.searchParams.set("q", isIsbnQuery(query) ? `isbn:${query.replace(/[\s-]/g, "").toUpperCase()}` : query);
  url.searchParams.set("maxResults", String(limit));
  url.searchParams.set("printType", "books");
  url.searchParams.set("orderBy", "relevance");
  if (apiKey) url.searchParams.set("key", apiKey);

  const data = await fetchJson<GoogleBooksResponse>(url.toString());
  return (data.items ?? [])
    .map(normalizeGoogleBook)
    .filter((book): book is ExternalBook => Boolean(book));
}

export async function searchOpenLibraryAuthors(query: string, limit: number) {
  const url = new URL("https://openlibrary.org/search/authors.json");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", String(limit));

  const data = await fetchJson<OpenLibraryAuthorSearchResponse>(url.toString());
  return (data.docs ?? [])
    .map((doc): ExternalAuthorResult | null => {
      const name = cleanText(doc.name)?.slice(0, MAX_AUTHOR_NAME_LENGTH) ?? null;
      if (!name) return null;
      const rawExternalId = doc.key?.trim() ? normalizeOpenLibraryId(doc.key.trim(), "authors") : null;
      const externalId = isValidExternalId(rawExternalId) ? rawExternalId : null;
      return {
        source: "openlibrary",
        external_id: externalId,
        name,
        birth_date: cleanText(doc.birth_date),
        death_date: cleanText(doc.death_date),
        top_work: cleanText(doc.top_work),
        work_count: typeof doc.work_count === "number" ? doc.work_count : null,
        photo_url: openLibraryPhoto(externalId) ?? openLibraryPhotoById(doc.photos?.[0]),
        external_url: externalId ? `https://openlibrary.org/authors/${externalId}` : null,
      };
    })
    .filter((author): author is ExternalAuthorResult => Boolean(author));
}

export async function searchGoogleBooksAuthors(query: string, limit: number) {
  const books = await searchGoogleBooks(query, Math.min(40, Math.max(limit * 3, limit)));
  const authors = new Map<string, ExternalAuthorResult>();

  for (const book of books) {
    for (const author of book.authors) {
      const key = author.name.toLocaleLowerCase();
      const existing = authors.get(key);
      if (existing) {
        existing.work_count = (existing.work_count ?? 0) + 1;
        continue;
      }
      authors.set(key, {
        source: "googlebooks",
        external_id: null,
        name: author.name,
        birth_date: null,
        death_date: null,
        top_work: book.title,
        work_count: 1,
        photo_url: null,
        external_url: null,
      });
    }
  }

  return [...authors.values()]
    .sort((a, b) => (b.work_count ?? 0) - (a.work_count ?? 0) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

function descriptionText(value: string | { value?: string } | null | undefined) {
  if (!value) return null;
  return cleanText(typeof value === "string" ? value : value.value);
}

async function fetchOpenLibraryAuthor(key: string) {
  const trimmedKey = key.trim();
  const externalId = normalizeOpenLibraryId(trimmedKey, "authors");
  const url = trimmedKey.startsWith("/")
    ? `https://openlibrary.org${trimmedKey}.json`
    : `https://openlibrary.org/authors/${encodeURIComponent(externalId)}.json`;
  const data = await fetchJson<OpenLibraryAuthorDoc>(url);
  const website = safeHttpUrl(
    data.links?.find((link) => safeHttpUrl(link.url))?.url
    ?? data.wikipedia,
  );
  return {
    name: cleanText(data.name) ?? externalId,
    external_id: externalId,
    url: `https://openlibrary.org/authors/${externalId}`,
    bio: descriptionText(data.bio),
    birth_date: cleanText(data.birth_date),
    death_date: cleanText(data.death_date),
    website,
    photo_url: openLibraryPhotoById(data.photos?.[0]) ?? openLibraryPhoto(externalId),
  };
}

async function fetchWikidataAuthor(openLibraryId: string): Promise<WikidataAuthorInfo | null> {
  if (!/^OL[A-Za-z0-9]+A$/.test(openLibraryId)) return null;
  const escapedId = openLibraryId.replace(/["\\]/g, "");
  const sparql = `SELECT ?item ?itemLabel ?itemDescription ?image ?website ?birth ?death WHERE {
    ?item wdt:P648 "${escapedId}" .
    OPTIONAL { ?item wdt:P18 ?image . }
    OPTIONAL { ?item wdt:P856 ?website . }
    OPTIONAL { ?item wdt:P569 ?birth . }
    OPTIONAL { ?item wdt:P570 ?death . }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
  } LIMIT 1`;
  const url = new URL("https://query.wikidata.org/sparql");
  url.searchParams.set("format", "json");
  url.searchParams.set("query", sparql);

  try {
    const response = await fetch(url.toString(), {
      headers: {
        Accept: "application/sparql-results+json",
        "User-Agent": OPEN_LIBRARY_USER_AGENT,
      },
      cache: "force-cache",
      next: { revalidate: AUTHOR_REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const data = await response.json() as {
      results?: {
        bindings?: Array<Record<string, { value?: string } | undefined>>;
      };
    };
    const row = data.results?.bindings?.[0];
    if (!row) return null;
    const value = (key: string) => row[key]?.value?.trim() || null;
    const itemUrl = value("item");
    const wikidataId = itemUrl?.split("/").pop() ?? null;
    const imageName = value("image")?.split("/").pop() ?? null;
    const imageUrl = imageName
      ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(decodeURIComponent(imageName))}?width=400`
      : null;
    return {
      wikidata_id: wikidataId,
      bio: value("itemDescription"),
      photo_url: safeHttpUrl(imageUrl),
      website: safeHttpUrl(value("website")),
      birth_date: value("birth")?.slice(0, 10) ?? null,
      death_date: value("death")?.slice(0, 10) ?? null,
    };
  } catch (error) {
    console.error("Wikidata author enrichment failed:", error);
    return null;
  }
}

async function fetchOpenLibraryAuthorWorks(externalId: string): Promise<ExternalAuthorWork[]> {
  try {
    const data = await fetchJson<OpenLibraryAuthorWorksResponse>(
      `https://openlibrary.org/authors/${encodeURIComponent(externalId)}/works.json?limit=24`,
      { revalidate: AUTHOR_REVALIDATE_SECONDS },
    );
    return (data.entries ?? [])
      .map((entry): ExternalAuthorWork | null => {
        const title = cleanText(entry.title)?.slice(0, MAX_TITLE_LENGTH) ?? null;
        const key = entry.key?.trim();
        if (!title || !key) return null;
        const workId = normalizeOpenLibraryId(key, "works");
        if (!isValidExternalId(workId)) return null;
        return {
          source: "openlibrary",
          external_id: workId,
          title,
          published_year: parseYear(entry.first_publish_year ?? entry.first_publish_date),
          cover_url: openLibraryCover(entry.covers?.find((id) => id > 0), null, null),
          external_url: `https://openlibrary.org/works/${workId}`,
        };
      })
      .filter((work): work is ExternalAuthorWork => Boolean(work));
  } catch (error) {
    console.error("Open Library author works lookup failed:", error);
    return [];
  }
}

export async function fetchExternalAuthorDetails(
  source: ExternalBookSource,
  identifier: string,
): Promise<ExternalAuthorDetail> {
  if (!isExternalBookSource(source)) {
    throw new Error("Unsupported external author source.");
  }
  const decodedIdentifier = decodeURIComponent(identifier).trim();
  if (!decodedIdentifier || decodedIdentifier.length > 200) {
    throw new Error("Invalid external author identifier.");
  }

  if (source === "googlebooks") {
    const escapedName = decodedIdentifier.replace(/"/g, " ").trim();
    const books = await searchGoogleBooks(`inauthor:"${escapedName}"`, 20);
    const works = books.map((book): ExternalAuthorWork => ({
      source: "googlebooks",
      external_id: book.external_id,
      title: book.title,
      published_year: book.published_year,
      cover_url: book.cover_url,
      external_url: book.external_url,
    }));
    return {
      source: "googlebooks",
      source_label: "Google Books",
      external_id: null,
      name: decodedIdentifier,
      birth_date: null,
      death_date: null,
      top_work: works[0]?.title ?? null,
      work_count: works.length,
      photo_url: null,
      external_url: null,
      bio: null,
      website: null,
      wikidata_id: null,
      works,
    };
  }

  const externalId = normalizeOpenLibraryId(decodedIdentifier, "authors");
  if (!isValidExternalId(externalId)) {
    throw new Error("Invalid Open Library author identifier.");
  }
  const [openLibraryAuthor, wikidata, works] = await Promise.all([
    fetchOpenLibraryAuthor(`/authors/${externalId}`),
    fetchWikidataAuthor(externalId),
    fetchOpenLibraryAuthorWorks(externalId),
  ]);
  return {
    source: "openlibrary",
    source_label: "Open Library + Wikidata",
    external_id: externalId,
    name: openLibraryAuthor.name,
    birth_date: wikidata?.birth_date ?? openLibraryAuthor.birth_date,
    death_date: wikidata?.death_date ?? openLibraryAuthor.death_date,
    top_work: works[0]?.title ?? null,
    work_count: works.length,
    photo_url: wikidata?.photo_url ?? openLibraryAuthor.photo_url,
    external_url: openLibraryAuthor.url,
    bio: wikidata?.bio ?? openLibraryAuthor.bio,
    website: wikidata?.website ?? openLibraryAuthor.website,
    wikidata_id: wikidata?.wikidata_id ?? null,
    wikidata_url: wikidata?.wikidata_id
      ? `https://www.wikidata.org/wiki/${wikidata.wikidata_id}`
      : null,
    works,
  };
}

function normalizeOpenLibraryEdition(
  entry: OpenLibraryEdition,
  fallbackTitle: string,
  workYear: number | null,
): ExternalEdition | null {
  const title = cleanText(entry.title)?.slice(0, MAX_TITLE_LENGTH) ?? fallbackTitle;
  const rawId = entry.key?.trim().replace(/^\/books\//, "") ?? null;
  const externalId = isValidExternalId(rawId) ? rawId : null;
  const isbns = pickIsbns([...(entry.isbn_13 ?? []), ...(entry.isbn_10 ?? [])]);
  const coverId = entry.covers?.find((id) => id > 0);
  const coverUrl = openLibraryCover(coverId, isbns.isbn_13, isbns.isbn_10);
  const languageKey = entry.languages?.[0]?.key?.split("/").pop();
  return {
    source: "openlibrary",
    external_id: externalId,
    title,
    subtitle: cleanText(entry.subtitle),
    publisher: cleanText(entry.publishers?.[0]),
    published_year: parseYear(entry.publish_date) ?? workYear,
    isbn_10: isbns.isbn_10,
    isbn_13: isbns.isbn_13,
    page_count: entry.number_of_pages && entry.number_of_pages > 0 ? entry.number_of_pages : null,
    language: normalizeLanguage(languageKey),
    format: cleanText(entry.physical_format ?? entry.format),
    cover_url: coverUrl,
    cover_source: coverUrl ? "Open Library" : null,
    cover_attribution: coverUrl && externalId
      ? `https://openlibrary.org/books/${externalId}`
      : null,
  };
}

export async function fetchExternalBook(source: ExternalBookSource, externalId: string): Promise<ExternalBook> {
  if (!isExternalBookSource(source)) {
    throw new Error("Unsupported external book source.");
  }
  if (!isValidExternalId(externalId)) {
    throw new Error("Invalid external book identifier.");
  }

  if (source === "googlebooks") {
    const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim();
    const url = new URL(`https://www.googleapis.com/books/v1/volumes/${encodeURIComponent(externalId)}`);
    if (apiKey) url.searchParams.set("key", apiKey);
    const data = await fetchJson<GoogleBooksVolume>(url.toString(), {
      revalidate: CANONICAL_REVALIDATE_SECONDS,
    });
    const book = normalizeGoogleBook(data);
    if (!book) throw new Error("The external book record is incomplete.");
    return book;
  }

  const workUrl = `https://openlibrary.org/works/${encodeURIComponent(externalId)}.json`;
  const editionsUrl = `https://openlibrary.org/works/${encodeURIComponent(externalId)}/editions.json?limit=50`;
  const [work, editions] = await Promise.all([
    fetchJson<OpenLibraryWork>(workUrl, { revalidate: CANONICAL_REVALIDATE_SECONDS }),
    fetchJson<OpenLibraryEditionsResponse>(editionsUrl, { revalidate: CANONICAL_REVALIDATE_SECONDS }).catch(() => null),
  ]);

  const title = cleanText(work.title)?.slice(0, MAX_TITLE_LENGTH) ?? null;
  if (!title) throw new Error("The external book record is incomplete.");

  const authorRefs = (work.authors ?? [])
    .map((item) => item.author?.key?.trim())
    .filter((key): key is string => Boolean(key))
    .slice(0, 20);
  const authorDocs = await Promise.all(
    authorRefs.map((key) => fetchOpenLibraryAuthor(key).catch(() => null)),
  );
  const authors: ExternalAuthor[] = authorRefs.map((key, index) => {
    const author = authorDocs[index];
    const normalizedKey = normalizeOpenLibraryId(key, "authors");
    const authorExternalId = isValidExternalId(normalizedKey) ? normalizedKey : null;
    return {
      name: (author?.name ?? normalizedKey).slice(0, MAX_AUTHOR_NAME_LENGTH),
      source: "openlibrary",
      external_id: authorExternalId,
      url: authorExternalId ? author?.url ?? `https://openlibrary.org/authors/${authorExternalId}` : null,
      bio: author?.bio ?? null,
      photo_url: author?.photo_url ?? null,
      birth_date: author?.birth_date ?? null,
      death_date: author?.death_date ?? null,
      website: author?.website ?? null,
    };
  });

  const workYear = parseYear(work.first_publish_date);
  const edition = selectOpenLibraryEdition(editions?.entries, workYear);
  const isbns = pickIsbns([...(edition?.isbn_13 ?? []), ...(edition?.isbn_10 ?? [])]);
  const coverId = work.covers?.find((id) => id > 0) ?? edition?.covers?.find((id) => id > 0);
  const coverUrl = openLibraryCover(coverId, isbns.isbn_13, isbns.isbn_10);
  const externalUrl = safeHttpUrl(`https://openlibrary.org/works/${externalId}`);
  const description = typeof work.description === "string"
    ? work.description
    : work.description?.value;
  const languageKey = edition?.languages?.[0]?.key?.split("/").pop();
  const editionMap = new Map<string, ExternalEdition>();
  for (const entry of editions?.entries ?? []) {
    const normalized = normalizeOpenLibraryEdition(entry, title, workYear);
    if (!normalized) continue;
    const key = normalized.external_id
      ?? normalized.isbn_13
      ?? normalized.isbn_10
      ?? `${normalized.title}:${normalized.published_year ?? "unknown"}:${normalized.publisher ?? "unknown"}`;
    if (!editionMap.has(key) && editionMap.size < 20) editionMap.set(key, normalized);
  }

  return {
    source: "openlibrary",
    external_id: externalId,
    title,
    subtitle: cleanText(work.subtitle),
    authors,
    description: cleanText(description),
    cover_url: coverUrl,
    cover_source: coverUrl ? "Open Library" : null,
    cover_attribution: coverUrl ? externalUrl : null,
    isbn_10: isbns.isbn_10,
    isbn_13: isbns.isbn_13,
    publisher: cleanText(edition?.publishers?.[0]),
    published_year: workYear ?? parseYear(edition?.publish_date),
    page_count: edition?.number_of_pages && edition.number_of_pages > 0 ? edition.number_of_pages : null,
    language: normalizeLanguage(languageKey),
    format: cleanText(edition?.physical_format ?? edition?.format),
    subjects: cleanSubjects(work.subjects),
    external_url: externalUrl,
    editions: [...editionMap.values()],
  };
}
