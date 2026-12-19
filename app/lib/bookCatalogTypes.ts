export type ExternalBookSource = "openlibrary" | "googlebooks";

export type ExternalAuthor = {
  name: string;
  source: ExternalBookSource;
  external_id: string | null;
  url?: string | null;
  bio?: string | null;
  photo_url?: string | null;
  birth_date?: string | null;
  death_date?: string | null;
  website?: string | null;
  wikidata_id?: string | null;
};

export type ExternalEdition = {
  source: ExternalBookSource;
  external_id: string | null;
  title: string;
  subtitle?: string | null;
  publisher: string | null;
  published_year: number | null;
  isbn_10: string | null;
  isbn_13: string | null;
  page_count: number | null;
  language: string | null;
  format: string | null;
  cover_url: string | null;
  cover_source?: string | null;
  cover_attribution?: string | null;
};

export type ExternalBook = {
  source: ExternalBookSource;
  external_id: string;
  title: string;
  subtitle: string | null;
  authors: ExternalAuthor[];
  description: string | null;
  cover_url: string | null;
  cover_source?: string | null;
  cover_attribution?: string | null;
  isbn_10: string | null;
  isbn_13: string | null;
  publisher: string | null;
  published_year: number | null;
  page_count: number | null;
  language: string | null;
  format?: string | null;
  subjects: string[];
  external_url: string | null;
  ratings_count?: number | null;
  ratings_average?: number | null;
  edition_count?: number | null;
  editions?: ExternalEdition[];
  in_readit?: boolean;
  work_id?: string | null;
};

export type ExternalAuthorResult = {
  source: ExternalBookSource;
  external_id: string | null;
  name: string;
  birth_date: string | null;
  death_date: string | null;
  top_work: string | null;
  work_count: number | null;
  photo_url: string | null;
  external_url: string | null;
  bio?: string | null;
  website?: string | null;
  wikidata_id?: string | null;
};

export type ExternalAuthorWork = {
  source: ExternalBookSource;
  external_id: string | null;
  title: string;
  published_year: number | null;
  cover_url: string | null;
  external_url: string | null;
  in_readit?: boolean;
  work_id?: string | null;
};

export type ExternalAuthorDetail = ExternalAuthorResult & {
  works: ExternalAuthorWork[];
  source_label: string;
  wikidata_url?: string | null;
};

export type BookSearchResponse = {
  books?: ExternalBook[];
  authors?: ExternalAuthorResult[];
  source?: string;
  cached?: boolean;
  error?: string;
};

export function isExternalBookSource(value: unknown): value is ExternalBookSource {
  return value === "openlibrary" || value === "googlebooks";
}

export function externalBookKey(book: Pick<ExternalBook, "source" | "external_id">) {
  return `${book.source}:${book.external_id}`;
}

export function externalAuthorPath(author: Pick<ExternalAuthorResult, "source" | "external_id" | "name">) {
  const identifier = author.external_id || author.name;
  return `/authors/${author.source}/${encodeURIComponent(identifier)}`;
}
