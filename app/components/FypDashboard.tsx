"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import VerifiedBadge from "./VerifiedBadge";
import { isActiveReaderAccount } from "../lib/readerEligibility";
import { friendlyErrorMessage, showErrorToast, showToast } from "../lib/toast";
import { usePlatform } from "./platform/PlatformProvider";
import { AndroidFypView, IosFypView } from "./platform/fyp/FypMobileViews";
import { LinuxFypView, MacosFypView, WindowsFypView } from "./platform/fyp/FypDesktopViews";
import type {
  FypPlatformViewProps,
  FypViewBook,
  FypViewFilterOption,
} from "./platform/fyp/FypViewShared";

type FypBook = {
  id: string;
  title: string;
  subtitle: string | null;
  author_display: string | null;
  description: string | null;
  cover_url: string | null;
  section: string | null;
  rating_avg: number | string | null;
  rating_count: number | null;
  like_count: number | null;
  tts_allowed: boolean | null;
  updated_at: string | null;
  uploaded_by: string | null;
};

type CreatorProfile = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified?: boolean | null;
};

type ShelfBookRow = {
  work_id: string;
};

type ShelfRow = {
  id: string;
  name: string;
  shelf_books: ShelfBookRow[] | null;
};

type FypBookEntry = FypBook & {
  creator: CreatorProfile | null;
  score: number;
  rank: number;
};

type FypFilter = "all" | "top-rated" | "most-liked" | "rising" | "read-aloud";

type IconName =
  | "sparkles"
  | "search"
  | "library"
  | "grid"
  | "plus"
  | "settings"
  | "arrow-right"
  | "star"
  | "heart"
  | "bookmark"
  | "check"
  | "menu"
  | "close"
  | "fire"
  | "headphones"
  | "clock"
  | "logout"
  | "upload"
  | "user"
  | "flag"
  | "play";

const FILTERS: Array<{ id: FypFilter; label: string; icon: IconName }> = [
  { id: "all", label: "Featured", icon: "sparkles" },
  { id: "top-rated", label: "Highest Rated", icon: "star" },
  { id: "most-liked", label: "Most Liked", icon: "heart" },
  { id: "rising", label: "New Releases", icon: "clock" },
  { id: "read-aloud", label: "Narration", icon: "headphones" },
];

const COVER_GRADIENTS = [
  "linear-gradient(145deg, #1d4ed8 0%, #0b2a6f 48%, #071225 100%)",
  "linear-gradient(145deg, #0f766e 0%, #0e4f63 48%, #071322 100%)",
  "linear-gradient(145deg, #6d28d9 0%, #3730a3 50%, #0a1228 100%)",
  "linear-gradient(145deg, #be123c 0%, #7f1d1d 50%, #140f1f 100%)",
  "linear-gradient(145deg, #b45309 0%, #7c2d12 48%, #141625 100%)",
  "linear-gradient(145deg, #0369a1 0%, #1e3a8a 52%, #09111f 100%)",
];

function Icon({ name, className = "h-4 w-4", filled = false }: { name: IconName; className?: string; filled?: boolean }) {
  const svgProps = {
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
        <svg {...svgProps}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m15.2 8.8-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1Z" />
        </svg>
      );
    case "search":
      return (
        <svg {...svgProps}>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
      );
    case "library":
      return (
        <svg {...svgProps}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
          <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
          <path d="M8 7h8" />
        </svg>
      );
    case "grid":
      return (
        <svg {...svgProps}>
          <rect x="3" y="3" width="8" height="8" rx="1.5" />
          <rect x="13" y="3" width="8" height="5" rx="1.5" />
          <rect x="13" y="10" width="8" height="11" rx="1.5" />
          <rect x="3" y="13" width="8" height="8" rx="1.5" />
        </svg>
      );
    case "plus":
      return (
        <svg {...svgProps}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "settings":
      return (
        <svg {...svgProps}>
          <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
          <circle cx="15" cy="7" r="2" />
          <circle cx="9" cy="17" r="2" />
        </svg>
      );
    case "arrow-right":
      return (
        <svg {...svgProps}>
          <path d="M5 12h14m-6-6 6 6-6 6" />
        </svg>
      );
    case "star":
      return (
        <svg {...svgProps}>
          <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z" />
        </svg>
      );
    case "heart":
      return (
        <svg {...svgProps}>
          <path d="M12 20.5s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.7a4.3 4.3 0 0 1 7.5 2.6c0 5.8-7.5 10.2-7.5 10.2Z" />
        </svg>
      );
    case "bookmark":
      return (
        <svg {...svgProps}>
          <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z" />
        </svg>
      );
    case "check":
      return (
        <svg {...svgProps}>
          <path d="m5 12.5 4.2 4.2L19 7" />
        </svg>
      );
    case "menu":
      return (
        <svg {...svgProps}>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      );
    case "close":
      return (
        <svg {...svgProps}>
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      );
    case "fire":
      return (
        <svg {...svgProps}>
          <path d="M4 17.5 9.5 12l3.5 3.5L20 7" />
          <path d="M15.5 7H20v4.5" />
        </svg>
      );
    case "headphones":
      return (
        <svg {...svgProps}>
          <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
          <rect x="3" y="14" width="4.5" height="6" rx="2" />
          <rect x="16.5" y="14" width="4.5" height="6" rx="2" />
        </svg>
      );
    case "clock":
      return (
        <svg {...svgProps}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </svg>
      );
    case "logout":
      return (
        <svg {...svgProps}>
          <path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" />
        </svg>
      );
    case "upload":
      return (
        <svg {...svgProps}>
          <path d="M12 16V5m0 0L8 9m4-4 4 4M5 19h14" />
        </svg>
      );
    case "user":
      return (
        <svg {...svgProps}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      );
    case "flag":
      return (
        <svg {...svgProps}>
          <path d="M5 21V5m0 0c5-4 9 4 14 0v10c-5 4-9-4-14 0" />
        </svg>
      );
    case "play":
      return (
        <svg {...svgProps}>
          <path d="m9 7 8 5-8 5V7Z" />
        </svg>
      );
    default:
      return null;
  }
}

function coverGradient(book: Pick<FypBook, "id" | "title">) {
  const seed = `${book.id}${book.title}`;
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) | 0;
  }
  return COVER_GRADIENTS[Math.abs(hash) % COVER_GRADIENTS.length];
}

function computeTrendingScore(book: FypBook, now: number) {
  const likes = Math.max(0, Number(book.like_count ?? 0) || 0);
  const ratingCount = Math.max(0, Number(book.rating_count ?? 0) || 0);
  const ratingAvg = Math.max(0, Number(book.rating_avg ?? 0) || 0);
  let score = likes * 3 + ratingCount * 2 + ratingAvg * 12;

  if (book.updated_at) {
    const updatedAt = new Date(book.updated_at).getTime();
    if (Number.isFinite(updatedAt)) {
      const ageDays = Math.max(0, (now - updatedAt) / 86_400_000);
      score += Math.max(0, 45 - ageDays) * 0.35;
    }
  }

  return score;
}

function timestamp(value: string | null) {
  if (!value) return 0;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatCount(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return value.toLocaleString();
}

function creatorDisplayName(book: FypBookEntry) {
  return book.creator?.display_name || book.creator?.username || book.author_display || "ReadIt creator";
}

function authorDisplayName(book: FypBookEntry) {
  return book.author_display || creatorDisplayName(book);
}

function FypBookCover({
  book,
  className = "",
}: {
  book: Pick<FypBook, "id" | "title" | "author_display" | "cover_url">;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const coverUrl = book.cover_url;
  const showImage = Boolean(coverUrl && failedUrl !== coverUrl);

  return (
    <div
      className={`relative overflow-hidden rounded-xl bg-slate-800 shadow-[0_18px_38px_-16px_rgba(0,0,0,0.85)] ${className}`}
      style={{ backgroundImage: coverGradient(book) }}
    >
      <div className="absolute inset-0 flex flex-col justify-between p-3 text-white/95">
        <span className="text-[8px] font-bold uppercase tracking-[0.22em] text-white/70">ReadIt</span>
        <div>
          <p className="font-serif text-sm font-bold leading-tight sm:text-base">{book.title}</p>
          <p className="mt-1 line-clamp-1 text-[9px] font-medium uppercase tracking-wider text-white/70">
            {book.author_display || "ReadIt creator"}
          </p>
        </div>
      </div>
      {showImage && coverUrl && (
        <Image
          src={coverUrl}
          alt={`Cover of ${book.title}`}
          fill
          unoptimized
          sizes="(max-width: 768px) 40vw, 240px"
          className="object-cover"
          onError={() => setFailedUrl(coverUrl)}
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/25 via-transparent to-white/10" />
      <div className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-white/25 via-black/20 to-black/40" />
    </div>
  );
}

function FypLoadingState() {
  return (
    <div aria-label="Loading the For You Page" role="status" className="mt-6">
      <div className="h-[340px] animate-pulse rounded-2xl border border-white/[0.08] bg-[#161d29]/85 sm:h-[400px]" />
      <div className="mt-8 h-5 w-40 animate-pulse rounded-full bg-white/[0.06]" />
      <div className="mt-4 flex gap-4 overflow-hidden">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="w-40 shrink-0 animate-pulse space-y-3 sm:w-44">
            <div className="aspect-[2/3] rounded-xl bg-white/[0.07]" />
            <div className="h-4 w-4/5 rounded-full bg-white/[0.06]" />
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyFypState() {
  return (
    <div className="mt-8 flex flex-col items-center justify-center overflow-hidden rounded-[24px] border border-white/[0.09] bg-[#161d29]/90 px-6 py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-slate-300">
        <Icon name="sparkles" className="h-7 w-7" />
      </div>
      <p className="mt-6 text-[10px] font-bold uppercase tracking-[0.22em] text-slate-500">Catalog</p>
      <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">No community titles yet</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">
        Community-published books appear here once they pass review. Browse the wider catalog or publish your own work.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/upload"
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500"
        >
          <Icon name="upload" className="h-4 w-4" />
          Publish a book
        </Link>
        <Link
          href="/studio"
          className="readit-social-pill inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
        >
          Writing Studio
        </Link>
        <Link
          href="/search"
          className="readit-social-pill inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
        >
          <Icon name="search" className="h-4 w-4" />
          Browse catalog
        </Link>
      </div>
    </div>
  );
}

export default function FypDashboard() {
  const router = useRouter();
  const { platform } = usePlatform();
  const [books, setBooks] = useState<FypBookEntry[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [shelves, setShelves] = useState<ShelfRow[]>([]);
  const [savedWorkIds, setSavedWorkIds] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<FypFilter>("all");
  const [showAll, setShowAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingBookId, setSavingBookId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let active = true;

    const loadFeed = async () => {
      setLoading(true);
      setError("");

      const worksResult = await supabase
        .from("works")
        .select(
          "id, title, subtitle, author_display, description, cover_url, section, rating_avg, rating_count, like_count, tts_allowed, updated_at, uploaded_by"
        )
        .eq("status", "published")
        .eq("visibility", "published")
        .not("uploaded_by", "is", null)
        .order("like_count", { ascending: false })
        .order("rating_count", { ascending: false })
        .limit(100);

      if (!active) return;

      if (worksResult.error) {
        setBooks([]);
        setError(friendlyErrorMessage(worksResult.error.message, "We could not load the For You feed right now. Please try again."));
        setLoading(false);
        return;
      }

      const workRows = (worksResult.data ?? []) as FypBook[];
      const creatorIds = Array.from(
        new Set(workRows.map((work) => work.uploaded_by).filter((id): id is string => Boolean(id)))
      );
      let creatorMap = new Map<string, CreatorProfile>();

      if (creatorIds.length > 0) {
        let profileRows: CreatorProfile[] = [];
        const verifiedProfilesResult = await supabase
          .from("profiles")
          .select("user_id, username, display_name, avatar_url, is_verified")
          .in("user_id", creatorIds);

        if (!active) return;

        if (!verifiedProfilesResult.error) {
          profileRows = (verifiedProfilesResult.data ?? []) as CreatorProfile[];
        } else if (verifiedProfilesResult.error.message.toLowerCase().includes("is_verified")) {
          const fallbackProfilesResult = await supabase
            .from("profiles")
            .select("user_id, username, display_name, avatar_url")
            .in("user_id", creatorIds);

          if (!active) return;

          if (!fallbackProfilesResult.error) {
            profileRows = (fallbackProfilesResult.data ?? []) as CreatorProfile[];
          }
        }

        creatorMap = new Map(profileRows.map((creator) => [creator.user_id, creator]));
      }

      const now = Date.now();
      const rankedBooks = workRows
        .map<FypBookEntry>((book) => ({
          ...book,
          creator: book.uploaded_by ? creatorMap.get(book.uploaded_by) ?? null : null,
          score: computeTrendingScore(book, now),
          rank: 0,
        }))
        .sort(
          (left, right) =>
            right.score - left.score ||
            (Number(right.rating_count ?? 0) || 0) - (Number(left.rating_count ?? 0) || 0) ||
            (Number(right.like_count ?? 0) || 0) - (Number(left.like_count ?? 0) || 0) ||
            left.title.localeCompare(right.title)
        )
        .map((book, index) => ({ ...book, rank: index + 1 }));

      setBooks(rankedBooks);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;

      const currentUserId = authError ? null : authData.user?.id ?? null;
      setUserId(currentUserId);

      if (!currentUserId) {
        setShelves([]);
        setSavedWorkIds(new Set());
        setLoading(false);
        return;
      }

      const shelvesResult = await supabase
        .from("library_shelves")
        .select("id, name, shelf_books(work_id)")
        .eq("user_id", currentUserId);

      if (!active) return;

      if (!shelvesResult.error) {
        const shelfRows = (shelvesResult.data ?? []) as unknown as ShelfRow[];
        const savedIds = new Set<string>();
        shelfRows.forEach((shelf) => {
          (shelf.shelf_books ?? []).forEach((item) => savedIds.add(item.work_id));
        });
        setShelves(shelfRows);
        setSavedWorkIds(savedIds);
      }

      setLoading(false);
    };

    void loadFeed();

    return () => {
      active = false;
    };
  }, [reloadToken]);

  const visibleBooks = useMemo(() => {
    const filtered = books.filter((book) => filter !== "read-aloud" || Boolean(book.tts_allowed));
    return [...filtered].sort((left, right) => {
      if (filter === "top-rated") {
        return (
          (Number(right.rating_avg ?? 0) || 0) - (Number(left.rating_avg ?? 0) || 0) ||
          (Number(right.rating_count ?? 0) || 0) - (Number(left.rating_count ?? 0) || 0) ||
          right.score - left.score
        );
      }
      if (filter === "most-liked") {
        return (
          (Number(right.like_count ?? 0) || 0) - (Number(left.like_count ?? 0) || 0) ||
          right.score - left.score ||
          left.title.localeCompare(right.title)
        );
      }
      if (filter === "rising") {
        return (
          timestamp(right.updated_at) - timestamp(left.updated_at) ||
          right.score - left.score ||
          left.title.localeCompare(right.title)
        );
      }
      return right.score - left.score || left.rank - right.rank;
    });
  }, [books, filter]);

  const featured = visibleBooks[0] ?? null;
  const feedBooks = visibleBooks.slice(1);
  const displayedFeed = showAll ? feedBooks : feedBooks.slice(0, 6);

  const addToLibrary = async (book: FypBookEntry) => {
    if (!userId) {
      router.push("/login?next=%2Ffyp");
      return;
    }

    if (savedWorkIds.has(book.id)) {
      showToast(`“${book.title}” is already in your library.`);
      return;
    }

    setSavingBookId(book.id);

    try {
      const eligibility = await isActiveReaderAccount();
      if (eligibility.error) {
        showErrorToast(eligibility.error, "Could not check your account status.");
        return;
      }
      if (!eligibility.active) {
        showErrorToast("Your account must be active to save books to your library.");
        return;
      }

      let targetShelfId = shelves.find((shelf) => shelf.name.trim().toLowerCase() === "want to read")?.id;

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
          setShelves((current) =>
            current.some((shelf) => shelf.id === existingShelf.id)
              ? current
              : [...current, { id: existingShelf.id, name: existingShelf.name, shelf_books: [] }]
          );
        } else if (createdShelf) {
          targetShelfId = createdShelf.id;
          setShelves((current) => [
            ...current,
            { id: createdShelf.id, name: createdShelf.name, shelf_books: [] },
          ]);
        }
      }

      if (!targetShelfId) throw new Error("Could not find a shelf for this book.");

      const { error: addError } = await supabase
        .from("shelf_books")
        .insert({ shelf_id: targetShelfId, work_id: book.id });

      if (addError && addError.code !== "23505") throw new Error(addError.message);

      setSavedWorkIds((current) => new Set(current).add(book.id));
      setShelves((current) =>
        current.map((shelf) =>
          shelf.id === targetShelfId && !(shelf.shelf_books ?? []).some((item) => item.work_id === book.id)
            ? { ...shelf, shelf_books: [...(shelf.shelf_books ?? []), { work_id: book.id }] }
            : shelf
        )
      );
      showToast(`“${book.title}” was added to your Want to Read shelf.`);
    } catch (saveError) {
      showErrorToast(
        saveError instanceof Error ? saveError.message : "",
        "Could not update your library.",
      );
    } finally {
      setSavingBookId(null);
    }
  };

  const featuredBadge = !featured
    ? ""
    : filter === "top-rated"
      ? "Highest rated"
      : filter === "most-liked"
        ? "Most liked"
        : filter === "rising"
          ? "New release"
          : filter === "read-aloud"
            ? "Narration available"
            : `Featured #${featured.rank}`;

  const toViewBook = (book: FypBookEntry): FypViewBook => ({
    id: book.id,
    title: book.title,
    subtitle: book.subtitle,
    description: book.description,
    author: authorDisplayName(book),
    creatorName: creatorDisplayName(book),
    username: book.creator?.username ?? null,
    verified: Boolean(book.creator?.is_verified),
    coverUrl: book.cover_url,
    ratingAvg: Number(book.rating_avg ?? 0) || 0,
    ratingCount: Number(book.rating_count ?? 0) || 0,
    likeCount: Number(book.like_count ?? 0) || 0,
    section: book.section,
    rank: book.rank,
    ttsAllowed: Boolean(book.tts_allowed),
  });

  if (platform !== "web") {
    const viewFilters: FypViewFilterOption[] = FILTERS.map((item) => ({
      id: item.id,
      label: item.label,
      icon: item.icon as FypViewFilterOption["icon"],
    }));
    const viewProps: FypPlatformViewProps = {
      filters: viewFilters,
      filter,
      featuredBadge,
      featured: featured ? toViewBook(featured) : null,
      feed: displayedFeed.map(toViewBook),
      totalFeedCount: feedBooks.length,
      showAll,
      loading,
      error,
      savedIds: savedWorkIds,
      savingId: savingBookId,
      onFilter: (nextFilter) => {
        setFilter(nextFilter);
        setShowAll(false);
      },
      onToggleShowAll: () => setShowAll((current) => !current),
      onAddToLibrary: (bookId) => {
        const target = books.find((book) => book.id === bookId);
        if (target) void addToLibrary(target);
      },
      onRetry: () => setReloadToken((value) => value + 1),
    };

    if (platform === "android") return <AndroidFypView {...viewProps} />;
    if (platform === "ios") return <IosFypView {...viewProps} />;
    if (platform === "windows") return <WindowsFypView {...viewProps} />;
    if (platform === "macos") return <MacosFypView {...viewProps} />;
    if (platform === "linux") return <LinuxFypView {...viewProps} />;
  }

  return (
    <div className="relative min-h-screen bg-[#0b0f17] text-slate-100 selection:bg-blue-500/40">
      <main className="relative mx-auto w-full max-w-[1440px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
        <div className="flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="FYP filters">
          {FILTERS.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(item.id);
                  setShowAll(false);
                }}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? "border-blue-400/30 bg-blue-600 text-white shadow-[0_10px_24px_-14px_rgba(37,99,235,0.65)]"
                    : "readit-social-pill"
                }`}
              >
                <Icon name={item.icon} className="h-4 w-4" filled={item.id === "top-rated"} />
                {item.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <FypLoadingState />
        ) : error ? (
          <div className="mt-8 flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#161d29]/85 px-6 py-14 text-center">
            <h2 className="text-xl font-bold text-white">Could not load the feed</h2>
            <p className="mt-2 max-w-md text-sm leading-6 text-slate-400">{error}</p>
            <button
              type="button"
              onClick={() => setReloadToken((value) => value + 1)}
              className="mt-6 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              Try again
            </button>
          </div>
        ) : !featured ? (
          <EmptyFypState />
        ) : (
          <>
            <section className="relative mt-5 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#161d29]">
              <div className="absolute inset-0 opacity-30" style={{ backgroundImage: coverGradient(featured) }} />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0b0f17] via-[#0b0f17]/90 to-[#0b0f17]/30" />
              <div className="relative grid gap-6 p-5 sm:grid-cols-[170px_minmax(0,1fr)] sm:items-end sm:p-7 lg:grid-cols-[200px_minmax(0,1fr)] lg:p-9">
                <Link
                  href={`/works/${featured.id}`}
                  className="hidden w-full overflow-hidden rounded-xl shadow-[0_18px_40px_-20px_rgba(0,0,0,0.85)] ring-1 ring-white/15 transition duration-300 hover:ring-blue-400/40 sm:block"
                  aria-label={`View ${featured.title}`}
                >
                  <FypBookCover book={featured} className="aspect-[2/3] w-full" />
                </Link>

                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-300">{featuredBadge}</span>
                  <h1 className="mt-2 line-clamp-2 text-2xl font-bold leading-tight tracking-tight text-white sm:text-4xl lg:text-5xl">
                    <Link href={`/works/${featured.id}`} className="transition hover:text-blue-200">
                      {featured.title}
                    </Link>
                  </h1>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                    <span className="font-medium">{authorDisplayName(featured)}</span>
                    {featured.creator?.is_verified && <VerifiedBadge className="h-3.5 w-3.5" />}
                    {featured.creator?.username && (
                      <Link href={`/u/${encodeURIComponent(featured.creator.username)}`} className="text-slate-400 transition hover:text-white">
                        @{featured.creator.username}
                      </Link>
                    )}
                    {Number(featured.rating_count ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1 text-slate-300">
                        <Icon name="star" className="h-3.5 w-3.5 text-amber-400" filled />
                        {Number(featured.rating_avg ?? 0).toFixed(1)}
                        <span className="text-slate-500">({formatCount(Number(featured.rating_count ?? 0))})</span>
                      </span>
                    )}
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-2.5">
                    <Link
                      href={`/works/${featured.id}/read`}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
                    >
                      <Icon name="play" className="h-4 w-4" filled />
                      Read now
                    </Link>
                    <Link
                      href={`/works/${featured.id}`}
                      className="readit-social-pill inline-flex items-center rounded-lg px-4 py-2.5 text-sm font-semibold"
                    >
                      Details
                    </Link>
                    <button
                      type="button"
                      onClick={() => void addToLibrary(featured)}
                      disabled={savingBookId === featured.id}
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition disabled:cursor-wait disabled:opacity-60 ${
                        savedWorkIds.has(featured.id)
                          ? "border-blue-400/30 bg-blue-500/15 text-blue-200"
                          : "readit-social-pill"
                      }`}
                      aria-label={
                        savedWorkIds.has(featured.id)
                          ? `${featured.title} is in your library`
                          : `Add ${featured.title} to your library`
                      }
                      title={savedWorkIds.has(featured.id) ? "In your library" : "Add to library"}
                    >
                      <Icon name="bookmark" className="h-[18px] w-[18px]" filled={savedWorkIds.has(featured.id)} />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="mt-9" aria-labelledby="fyp-feed-heading">
              <div className="flex items-end justify-between gap-3">
                <h2 id="fyp-feed-heading" className="text-lg font-bold tracking-tight text-white sm:text-xl">
                  More to explore
                </h2>
                {feedBooks.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAll((current) => !current)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-blue-300 transition hover:text-blue-200"
                  >
                    {showAll ? "Show less" : `Show all ${feedBooks.length}`}
                    <Icon name="arrow-right" className="h-4 w-4" />
                  </button>
                )}
              </div>

              {displayedFeed.length > 0 ? (
                <div className="mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 sm:gap-5">
                  {displayedFeed.map((book) => {
                    const isSaved = savedWorkIds.has(book.id);
                    const ratingCount = Number(book.rating_count ?? 0) || 0;
                    const ratingValue = Number(book.rating_avg ?? 0) || 0;
                    return (
                      <article key={book.id} className="group relative w-40 shrink-0 snap-start sm:w-44">
                        <div className="relative">
                          <Link
                            href={`/works/${book.id}`}
                            className="block overflow-hidden rounded-xl ring-1 ring-white/10 transition duration-300 group-hover:scale-[1.03] group-hover:ring-blue-400/40"
                            aria-label={`View ${book.title}`}
                          >
                            <FypBookCover book={book} className="aspect-[2/3] w-full" />
                          </Link>
                          {ratingCount > 0 && (
                            <span className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                              <Icon name="star" className="h-2.5 w-2.5 text-amber-400" filled />
                              {ratingValue.toFixed(1)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => void addToLibrary(book)}
                            disabled={savingBookId === book.id}
                            aria-label={
                              isSaved
                                ? `${book.title} is in your library`
                                : `Add ${book.title} to your library`
                            }
                            title={isSaved ? "In your library" : "Add to library"}
                            className={`absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-sm transition disabled:cursor-wait disabled:opacity-60 ${
                              isSaved
                                ? "border-blue-400/40 bg-blue-600/85 text-white"
                                : "border-white/25 bg-black/55 text-white hover:bg-black/75"
                            }`}
                          >
                            <Icon name="bookmark" className="h-4 w-4" filled={isSaved} />
                          </button>
                        </div>
                        <div className="mt-2.5 min-w-0">
                          <Link
                            href={`/works/${book.id}`}
                            className="block truncate text-sm font-semibold text-slate-100 transition group-hover:text-blue-200"
                          >
                            {book.title}
                          </Link>
                          <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-400">
                            <span className="truncate">{authorDisplayName(book)}</span>
                            {book.creator?.is_verified && <VerifiedBadge className="h-3 w-3 shrink-0" />}
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-4 flex flex-col items-start justify-between gap-4 rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] p-5 sm:flex-row sm:items-center">
                  <p className="text-sm text-slate-400">No other titles in this view.</p>
                  <Link href="/upload" className="readit-social-pill rounded-lg px-4 py-2 text-sm font-semibold">
                    Publish a book
                  </Link>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
