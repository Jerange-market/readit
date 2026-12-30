"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

export type FypViewFilter = "all" | "top-rated" | "most-liked" | "rising" | "read-aloud";

export type FypViewFilterOption = {
  id: FypViewFilter;
  label: string;
  icon: FypGlyphName;
};

export type FypViewBook = {
  id: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  author: string;
  creatorName: string;
  username: string | null;
  verified: boolean;
  coverUrl: string | null;
  ratingAvg: number;
  ratingCount: number;
  likeCount: number;
  section: string | null;
  rank: number;
  ttsAllowed: boolean;
};

export type FypPlatformViewProps = {
  filters: FypViewFilterOption[];
  filter: FypViewFilter;
  featuredBadge: string;
  featured: FypViewBook | null;
  feed: FypViewBook[];
  totalFeedCount: number;
  showAll: boolean;
  loading: boolean;
  error: string;
  savedIds: Set<string>;
  savingId: string | null;
  onFilter: (filter: FypViewFilter) => void;
  onToggleShowAll: () => void;
  onAddToLibrary: (bookId: string) => void;
  onRetry: () => void;
};

export type FypGlyphName =
  | "sparkles"
  | "star"
  | "heart"
  | "clock"
  | "headphones"
  | "play"
  | "bookmark"
  | "arrow-right"
  | "search"
  | "upload"
  | "book";

export function FypGlyph({ name, className = "h-4 w-4", filled = false }: { name: FypGlyphName; className?: string; filled?: boolean }) {
  const props = {
    viewBox: "0 0 24 24",
    fill: filled ? "currentColor" : "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true as const,
  };
  switch (name) {
    case "sparkles":
      return (
        <svg {...props}>
          <path d="M12 3.5 13.7 8l4.5 1.7-4.5 1.7L12 16l-1.7-4.6L5.8 9.7 10.3 8 12 3.5Z" />
          <path d="m18.5 15.5.8 2.5 2.5.8-2.5.8-.8 2.4-.8-2.4-2.5-.8 2.5-.8.8-2.5Z" />
        </svg>
      );
    case "star":
      return (
        <svg {...props}>
          <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z" />
        </svg>
      );
    case "heart":
      return (
        <svg {...props}>
          <path d="M12 20.5s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.7a4.3 4.3 0 0 1 7.5 2.6c0 5.8-7.5 10.2-7.5 10.2Z" />
        </svg>
      );
    case "clock":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </svg>
      );
    case "headphones":
      return (
        <svg {...props}>
          <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
          <rect x="3" y="14" width="4.5" height="6" rx="2" />
          <rect x="16.5" y="14" width="4.5" height="6" rx="2" />
        </svg>
      );
    case "play":
      return (
        <svg {...props}>
          <path d="m9 7 8 5-8 5V7Z" />
        </svg>
      );
    case "bookmark":
      return (
        <svg {...props}>
          <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z" />
        </svg>
      );
    case "arrow-right":
      return (
        <svg {...props}>
          <path d="M5 12h14m-6-6 6 6-6 6" />
        </svg>
      );
    case "search":
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
      );
    case "upload":
      return (
        <svg {...props}>
          <path d="M12 16V5m0 0L8 9m4-4 4 4M5 19h14" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
          <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
        </svg>
      );
  }
}

const COVER_GRADIENTS = [
  "linear-gradient(145deg, #1d4ed8 0%, #0b2a6f 48%, #071225 100%)",
  "linear-gradient(145deg, #0f766e 0%, #0e4f63 48%, #071322 100%)",
  "linear-gradient(145deg, #6d28d9 0%, #3730a3 50%, #0a1228 100%)",
  "linear-gradient(145deg, #be123c 0%, #7f1d1d 50%, #140f1f 100%)",
  "linear-gradient(145deg, #b45309 0%, #7c2d12 48%, #141625 100%)",
  "linear-gradient(145deg, #0369a1 0%, #1e3a8a 52%, #09111f 100%)",
];

function coverGradient(book: Pick<FypViewBook, "id" | "title">) {
  const seed = `${book.id}${book.title}`;
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) | 0;
  }
  return COVER_GRADIENTS[Math.abs(hash) % COVER_GRADIENTS.length];
}

export function PlatformBookCover({
  book,
  className = "",
  sizes = "(max-width: 768px) 40vw, 240px",
}: {
  book: Pick<FypViewBook, "id" | "title" | "author" | "coverUrl">;
  className?: string;
  sizes?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(book.coverUrl && failedUrl !== book.coverUrl);

  return (
    <div className={`platform-book-cover ${className}`.trim()} style={{ backgroundImage: coverGradient(book) }}>
      <div className="platform-book-fallback">
        <span>ReadIt</span>
        <div>
          <strong>{book.title}</strong>
          <small>{book.author}</small>
        </div>
      </div>
      {showImage && book.coverUrl && (
        <Image
          src={book.coverUrl}
          alt={`Cover of ${book.title}`}
          fill
          unoptimized
          sizes={sizes}
          className="object-cover"
          onError={() => setFailedUrl(book.coverUrl)}
        />
      )}
      <span className="platform-book-sheen" aria-hidden="true" />
    </div>
  );
}

export function ViewLoading({ variant }: { variant: string }) {
  return (
    <div className={`fyp-state fyp-state-loading fyp-state-${variant}`} role="status" aria-label="Loading the For You feed">
      <div className="fyp-skeleton fyp-skeleton-hero" />
      <div className="fyp-skeleton-row">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="fyp-skeleton-card">
            <div className="fyp-skeleton fyp-skeleton-cover" />
            <div className="fyp-skeleton fyp-skeleton-line" />
            <div className="fyp-skeleton fyp-skeleton-line is-short" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ViewError({ variant, error, onRetry }: { variant: string; error: string; onRetry: () => void }) {
  return (
    <div className={`fyp-state fyp-state-message fyp-state-${variant}`} role="alert">
      <span className="fyp-state-icon"><FypGlyph name="book" className="h-6 w-6" /></span>
      <h2>Could not load the feed</h2>
      <p>{error}</p>
      <button type="button" onClick={onRetry} className="fyp-primary-action">
        Try again
      </button>
    </div>
  );
}

export function ViewEmpty({ variant }: { variant: string }) {
  return (
    <div className={`fyp-state fyp-state-message fyp-state-${variant}`}>
      <span className="fyp-state-icon"><FypGlyph name="sparkles" className="h-6 w-6" /></span>
      <h2>No community titles yet</h2>
      <p>
        Community-published books appear here once they pass review. Browse the wider catalog or publish your own work.
      </p>
      <div className="fyp-empty-actions">
        <Link href="/upload" className="fyp-primary-action">
          <FypGlyph name="upload" className="h-4 w-4" />
          Publish a book
        </Link>
        <Link href="/studio" className="fyp-secondary-action">Writing Studio</Link>
        <Link href="/search" className="fyp-secondary-action">
          <FypGlyph name="search" className="h-4 w-4" />
          Browse catalog
        </Link>
      </div>
    </div>
  );
}

export function BookmarkButton({
  book,
  saved,
  saving,
  onAdd,
  className = "",
}: {
  book: FypViewBook;
  saved: boolean;
  saving: boolean;
  onAdd: (bookId: string) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onAdd(book.id)}
      disabled={saving}
      aria-label={saved ? `${book.title} is in your library` : `Add ${book.title} to your library`}
      title={saved ? "In your library" : "Add to library"}
      aria-pressed={saved}
      className={`fyp-bookmark${saved ? " is-saved" : ""}${saving ? " is-saving" : ""} ${className}`.trim()}
    >
      <FypGlyph name="bookmark" className="h-[18px] w-[18px]" filled={saved} />
    </button>
  );
}

export function BookMeta({
  book,
  className = "",
}: {
  book: FypViewBook;
  className?: string;
}) {
  return (
    <div className={`fyp-book-meta ${className}`.trim()}>
      {book.ratingCount > 0 && (
        <span className="fyp-rating">
          <FypGlyph name="star" className="h-3.5 w-3.5" filled />
          {book.ratingAvg.toFixed(1)}
          <small>({book.ratingCount.toLocaleString()})</small>
        </span>
      )}
      {book.ttsAllowed && (
        <span className="fyp-tts">
          <FypGlyph name="headphones" className="h-3.5 w-3.5" />
          Audio
        </span>
      )}
    </div>
  );
}
