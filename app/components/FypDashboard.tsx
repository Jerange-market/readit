"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";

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
  { id: "all", label: "All For You", icon: "sparkles" },
  { id: "top-rated", label: "Top Rated", icon: "star" },
  { id: "most-liked", label: "Most Liked", icon: "heart" },
  { id: "rising", label: "New & Rising", icon: "clock" },
  { id: "read-aloud", label: "Read Aloud", icon: "headphones" },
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
          <path d="M12 3.5 13.7 8l4.5 1.7-4.5 1.7L12 16l-1.7-4.6L5.8 9.7 10.3 8 12 3.5Z" />
          <path d="m18.5 15.5.8 2.5 2.5.8-2.5.8-.8 2.4-.8-2.4-2.5-.8 2.5-.8.8-2.5Z" />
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
          <path d="M12 3.5c.6 3 3.8 4.6 3.8 8.2a3.8 3.8 0 0 1-7.6 0c0-1.2.4-2.2 1.2-3.2.2 1.3.9 2 1.8 2.2.4-2.4.2-4.5.8-7.2Z" />
          <path d="M8.5 16.5c.5 1.7 1.8 2.7 3.5 2.7s3-1 3.5-2.7" />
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

function filterTag(book: FypBookEntry, filter: FypFilter) {
  if (filter === "top-rated") return "Top rated";
  if (filter === "most-liked") return "Most liked";
  if (filter === "rising") return "New & rising";
  if (filter === "read-aloud") return "Read aloud";
  return `#${book.rank} trending`;
}

function FypAvatar({
  profile,
  name,
  size = "md",
}: {
  profile: CreatorProfile | null;
  name: string;
  size?: "sm" | "md" | "lg";
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const avatarUrl = profile?.avatar_url ?? null;
  const showImage = Boolean(avatarUrl && failedUrl !== avatarUrl);
  const sizeClass = size === "lg" ? "h-12 w-12 text-lg" : size === "sm" ? "h-8 w-8 text-xs" : "h-10 w-10 text-sm";

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 via-sky-500 to-cyan-400 font-bold text-white ring-1 ring-white/15 ${sizeClass}`}
    >
      <span>{initial}</span>
      {showImage && avatarUrl && (
        <Image
          src={avatarUrl}
          alt=""
          aria-hidden="true"
          fill
          unoptimized
          sizes="48px"
          className="object-cover"
          onError={() => setFailedUrl(avatarUrl)}
        />
      )}
    </span>
  );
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
    <div aria-label="Loading the For You Page" role="status" className="mt-7">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_310px]">
        <div className="rounded-[28px] border border-white/10 bg-[#0c1c34]/75 p-5 sm:p-7">
          <div className="grid animate-pulse gap-6 sm:grid-cols-[180px_minmax(0,1fr)]">
            <div className="mx-auto aspect-[2/3] w-40 rounded-2xl bg-white/[0.07] sm:mx-0 sm:w-full" />
            <div className="space-y-4">
              <div className="h-6 w-44 rounded-full bg-white/[0.07]" />
              <div className="h-10 w-4/5 rounded-xl bg-white/[0.07]" />
              <div className="h-4 w-1/3 rounded-full bg-white/[0.06]" />
              <div className="space-y-2 pt-2">
                <div className="h-3.5 w-full rounded-full bg-white/[0.05]" />
                <div className="h-3.5 w-11/12 rounded-full bg-white/[0.05]" />
                <div className="h-3.5 w-3/4 rounded-full bg-white/[0.05]" />
              </div>
              <div className="flex gap-3 pt-3">
                <div className="h-11 w-32 rounded-xl bg-blue-500/20" />
                <div className="h-11 w-28 rounded-xl bg-white/[0.06]" />
              </div>
            </div>
          </div>
        </div>
        <div className="h-[360px] animate-pulse rounded-[28px] border border-white/10 bg-[#0c1c34]/75" />
      </div>
      <div className="mt-9 space-y-4">
        <div className="h-6 w-56 animate-pulse rounded-full bg-white/[0.07]" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="flex animate-pulse gap-4 rounded-2xl border border-white/10 bg-[#0c1c34]/65 p-3">
              <div className="aspect-[2/3] w-20 shrink-0 rounded-xl bg-white/[0.07] sm:w-24" />
              <div className="flex-1 space-y-3 py-1">
                <div className="h-3 w-20 rounded-full bg-white/[0.07]" />
                <div className="h-5 w-4/5 rounded-lg bg-white/[0.07]" />
                <div className="h-3 w-1/2 rounded-full bg-white/[0.05]" />
                <div className="h-8 w-full rounded-lg bg-white/[0.05]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function EmptyFypState() {
  return (
    <div className="mt-8 flex flex-col items-center justify-center overflow-hidden rounded-[28px] border border-white/10 bg-[#0c1c34]/70 px-6 py-16 text-center shadow-[0_30px_80px_-36px_rgba(2,8,23,0.95)]">
      <div className="relative">
        <div className="absolute inset-0 rounded-full bg-blue-500/30 blur-2xl" />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-blue-400/20 bg-gradient-to-br from-blue-500/20 to-cyan-400/10 text-blue-300">
          <Icon name="sparkles" className="h-8 w-8" />
        </div>
      </div>
      <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.22em] text-blue-300">Community stories</p>
      <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">Your For You Page is warming up</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">
        Books published by ReadIt creators will appear here as soon as they are approved. This feed only shows real
        books written and shared by people in the ReadIt community.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/upload"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3 text-sm font-semibold text-white shadow-[0_18px_40px_-16px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400"
        >
          <Icon name="upload" className="h-4 w-4" />
          Upload your book
        </Link>
        <Link
          href="/search"
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08]"
        >
          <Icon name="search" className="h-4 w-4" />
          Explore the catalog
        </Link>
      </div>
    </div>
  );
}

export default function FypDashboard() {
  const router = useRouter();
  const [books, setBooks] = useState<FypBookEntry[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [shelves, setShelves] = useState<ShelfRow[]>([]);
  const [savedWorkIds, setSavedWorkIds] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<FypFilter>("all");
  const [showAll, setShowAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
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
        setError(worksResult.error.message);
        setLoading(false);
        return;
      }

      const workRows = (worksResult.data ?? []) as FypBook[];
      const creatorIds = Array.from(
        new Set(workRows.map((work) => work.uploaded_by).filter((id): id is string => Boolean(id)))
      );
      let creatorMap = new Map<string, CreatorProfile>();

      if (creatorIds.length > 0) {
        const profilesResult = await supabase
          .from("profiles")
          .select("user_id, username, display_name, avatar_url")
          .in("user_id", creatorIds);

        if (!active) return;

        if (!profilesResult.error) {
          creatorMap = new Map(
            ((profilesResult.data ?? []) as CreatorProfile[]).map((creator) => [creator.user_id, creator])
          );
        }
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

  const creatorCount = useMemo(
    () => new Set(books.map((book) => book.uploaded_by).filter(Boolean)).size,
    [books]
  );
  const featured = visibleBooks[0] ?? null;
  const feedBooks = visibleBooks.slice(1);
  const displayedFeed = showAll ? feedBooks : feedBooks.slice(0, 6);

  const addToLibrary = async (book: FypBookEntry) => {
    setActionError("");
    setNotice("");

    if (!userId) {
      router.push("/login?next=%2Ffyp");
      return;
    }

    if (savedWorkIds.has(book.id)) {
      setNotice(`“${book.title}” is already in your library.`);
      return;
    }

    setSavingBookId(book.id);

    try {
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
      setNotice(`“${book.title}” was added to your Want to Read shelf.`);
    } catch (saveError) {
      setActionError(saveError instanceof Error ? saveError.message : "Could not update your library.");
    } finally {
      setSavingBookId(null);
    }
  };

  const selectedFilterLabel = FILTERS.find((item) => item.id === filter)?.label ?? "All For You";
  const featuredBadge = !featured
    ? ""
    : filter === "top-rated"
      ? "Top rated on ReadIt"
      : filter === "most-liked"
        ? "Most liked on ReadIt"
        : filter === "rising"
          ? "Rising on ReadIt"
          : filter === "read-aloud"
            ? "Read-aloud pick"
            : `Trending #${featured.rank} on ReadIt`;

  return (
    <div className="relative min-h-screen scroll-smooth bg-[#060f1e] text-slate-100 selection:bg-blue-500/40">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 top-[-12rem] h-[34rem] w-[34rem] rounded-full bg-blue-700/20 blur-[120px]" />
        <div className="absolute right-[-10rem] top-24 h-[30rem] w-[30rem] rounded-full bg-cyan-500/10 blur-[120px]" />
        <div className="absolute bottom-[-16rem] left-1/3 h-[32rem] w-[32rem] rounded-full bg-indigo-600/10 blur-[130px]" />
        <div
          className="absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.08) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
          }}
        />
      </div>

<main className="relative mx-auto w-full max-w-[1380px] px-4 pb-14 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pb-20">
            <section className="flex flex-wrap items-end justify-between gap-5">
              <div className="min-w-0 max-w-3xl">
                <div className="inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-blue-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-400 shadow-[0_0_12px_rgba(96,165,250,0.95)]" />
                  Trending from ReadIt creators
                </div>
                <h1 className="mt-4 text-3xl font-black tracking-[-0.03em] text-white sm:text-4xl lg:text-5xl">
                  For You <span className="bg-gradient-to-r from-blue-400 to-cyan-300 bg-clip-text text-transparent">Page</span>
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400 sm:text-[15px]">
                  Discover books written and published by people in the ReadIt community. The feed is ranked by real
                  reader likes, ratings, and momentum — only creator-published books make it here.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 backdrop-blur">
                  <p className="text-xl font-black tracking-tight text-white">{loading ? "—" : books.length}</p>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Creator books</p>
                </div>
                <div className="hidden rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 backdrop-blur sm:block">
                  <p className="text-xl font-black tracking-tight text-white">{loading ? "—" : creatorCount}</p>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Creators</p>
                </div>
              </div>
            </section>

            <div className="mt-6 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="FYP filters">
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
                    className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                      active
                        ? "border-blue-400/40 bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-[0_12px_30px_-14px_rgba(59,130,246,0.95)]"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:bg-white/[0.07] hover:text-white"
                    }`}
                  >
                    <Icon name={item.icon} className="h-4 w-4" filled={item.id === "top-rated"} />
                    {item.label}
                  </button>
                );
              })}
            </div>

            {(notice || actionError) && (
              <div className="mt-5 flex items-start gap-3">
                {notice && (
                  <p
                    role="status"
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
                  >
                    <Icon name="check" className="h-4 w-4 shrink-0 text-emerald-300" />
                    <span className="min-w-0 flex-1">{notice}</span>
                    <button
                      type="button"
                      aria-label="Dismiss message"
                      onClick={() => setNotice("")}
                      className="rounded-md p-1 text-emerald-300/70 transition hover:bg-emerald-400/10 hover:text-emerald-100"
                    >
                      <Icon name="close" className="h-3.5 w-3.5" />
                    </button>
                  </p>
                )}
                {actionError && (
                  <p
                    role="alert"
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-rose-400/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
                  >
                    <span className="min-w-0 flex-1">{actionError}</span>
                    <button
                      type="button"
                      aria-label="Dismiss error"
                      onClick={() => setActionError("")}
                      className="rounded-md p-1 text-rose-300/70 transition hover:bg-rose-400/10 hover:text-rose-100"
                    >
                      <Icon name="close" className="h-3.5 w-3.5" />
                    </button>
                  </p>
                )}
              </div>
            )}

            {loading ? (
              <FypLoadingState />
            ) : error ? (
              <div className="mt-8 flex flex-col items-center justify-center rounded-[28px] border border-rose-400/20 bg-rose-500/[0.06] px-6 py-16 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-400/20 bg-rose-500/10 text-rose-300">
                  <Icon name="library" className="h-7 w-7" />
                </div>
                <h2 className="mt-5 text-2xl font-black tracking-tight text-white">We couldn&apos;t load your FYP</h2>
                <p className="mt-2 max-w-lg text-sm leading-6 text-slate-400">{error}</p>
                <button
                  type="button"
                  onClick={() => setReloadToken((value) => value + 1)}
                  className="mt-6 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500"
                >
                  Try again
                </button>
              </div>
            ) : !featured ? (
              <EmptyFypState />
            ) : (
              <>
                <section className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_310px]" aria-label="Featured trending book">
                  <article className="group relative overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(135deg,rgba(15,32,59,0.98),rgba(7,19,37,0.98))] p-5 shadow-[0_32px_90px_-38px_rgba(2,8,23,0.95)] sm:p-7">
                    <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl transition duration-700 group-hover:bg-blue-400/25" />
                    <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-cyan-400/10 blur-3xl" />

                    <div className="relative grid gap-6 sm:grid-cols-[180px_minmax(0,1fr)] sm:items-start lg:grid-cols-[190px_minmax(0,1fr)] xl:grid-cols-[180px_minmax(0,1fr)] 2xl:grid-cols-[210px_minmax(0,1fr)]">
                      <div className="relative mx-auto w-40 sm:mx-0 sm:w-full">
                        <div className="absolute -inset-6 rounded-[2rem] bg-blue-500/20 blur-3xl" />
                        <div className="relative [transform:perspective(1100px)_rotateY(-8deg)] transition duration-500 group-hover:[transform:perspective(1100px)_rotateY(0deg)_translateY(-2px)]">
                          <FypBookCover book={featured} className="aspect-[2/3] w-full" />
                        </div>
                      </div>

                      <div className="flex min-w-0 flex-col">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/25 bg-blue-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-blue-200">
                            <Icon name="fire" className="h-3.5 w-3.5 text-blue-300" />
                            {featuredBadge}
                          </span>
                          <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-300">
                            ReadIt Original
                          </span>
                          {featured.tts_allowed && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/15 bg-cyan-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-cyan-200">
                              <Icon name="headphones" className="h-3.5 w-3.5" />
                              Read aloud
                            </span>
                          )}
                        </div>

                        <h2 className="mt-4 text-2xl font-black leading-tight tracking-[-0.025em] text-white sm:text-3xl lg:text-[2rem]">
                          <Link href={`/works/${featured.id}`} className="transition hover:text-blue-200">
                            {featured.title}
                          </Link>
                        </h2>

                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-400">
                          <span>
                            by <span className="font-semibold text-slate-200">{authorDisplayName(featured)}</span>
                          </span>
                          {featured.creator?.username && (
                            <>
                              <span className="text-slate-500">·</span>
                              <Link
                                href={`/u/${encodeURIComponent(featured.creator.username)}`}
                                className="font-medium text-blue-300 transition hover:text-blue-200"
                              >
                                Published by @{featured.creator.username}
                              </Link>
                            </>
                          )}
                        </div>

                        <p className="mt-4 line-clamp-4 text-sm leading-6 text-slate-300/85 sm:text-[15px]">
                          {featured.description ||
                            "This ReadIt creator hasn't added a description yet. Open the book to start reading."}
                        </p>

                        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
                          {Number(featured.rating_count ?? 0) > 0 ? (
                            <span className="inline-flex items-center gap-1.5">
                              <Icon name="star" className="h-4 w-4 text-amber-400" filled />
                              <span className="font-bold text-white">{Number(featured.rating_avg ?? 0).toFixed(1)}</span>
                              <span>
                                ({formatCount(Number(featured.rating_count ?? 0))}{" "}
                                {Number(featured.rating_count ?? 0) === 1 ? "rating" : "ratings"})
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5">
                              <Icon name="star" className="h-4 w-4 text-slate-500" />
                              Be the first to rate
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1.5">
                            <Icon name="heart" className="h-4 w-4 text-rose-400" filled={Number(featured.like_count ?? 0) > 0} />
                            {formatCount(Number(featured.like_count ?? 0))}{" "}
                            {Number(featured.like_count ?? 0) === 1 ? "like" : "likes"}
                          </span>
                        </div>

                        <div className="mt-6 flex flex-wrap items-center gap-2.5 sm:gap-3">
                          <Link
                            href={`/works/${featured.id}/read`}
                            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3 text-sm font-bold text-white shadow-[0_18px_42px_-16px_rgba(59,130,246,0.95)] transition hover:from-blue-500 hover:to-blue-400"
                          >
                            <Icon name="play" className="h-4 w-4" filled />
                            Read now
                          </Link>
                          <Link
                            href={`/works/${featured.id}`}
                            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                          >
                            Details
                            <Icon name="arrow-right" className="h-4 w-4 text-slate-400" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => void addToLibrary(featured)}
                            disabled={savingBookId === featured.id}
                            className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition disabled:cursor-wait disabled:opacity-60 ${
                              savedWorkIds.has(featured.id)
                                ? "border-blue-400/30 bg-blue-500/15 text-blue-200"
                                : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-blue-400/30 hover:bg-white/[0.08] hover:text-white"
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
                  </article>

                  <aside className="rounded-[28px] border border-white/10 bg-[#0b1b32]/80 p-5 shadow-[0_30px_80px_-38px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-400/20 bg-blue-500/10 text-blue-300">
                        <Icon name="sparkles" className="h-[18px] w-[18px]" />
                      </span>
                      <div>
                        <h2 className="text-sm font-bold text-white">Why it&apos;s on your FYP</h2>
                        <p className="text-[11px] text-slate-500">Live signals from the ReadIt community.</p>
                      </div>
                    </div>

                    <div className="mt-5 space-y-3">
                      <div className="flex gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-300">
                          <Icon name="fire" className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white">
                            {featured.rank === 1 ? "Leading the FYP right now" : `Trending #${featured.rank} in ReadIt`}
                          </p>
                          <p className="mt-1 text-[11px] leading-5 text-slate-400">
                            Ranked by likes, ratings, and recent reader momentum.
                          </p>
                        </div>
                      </div>

                      <div className="flex gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400/10 text-amber-300">
                          <Icon name="star" className="h-4 w-4" filled />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white">Reader response</p>
                          <p className="mt-1 text-[11px] leading-5 text-slate-400">
                            {Number(featured.rating_count ?? 0) > 0
                              ? `${Number(featured.rating_avg ?? 0).toFixed(1)} average from ${formatCount(Number(featured.rating_count ?? 0))} ${
                                  Number(featured.rating_count ?? 0) === 1 ? "rating" : "ratings"
                                }.`
                              : "No ratings yet — be the first reader to rate it."}
                          </p>
                        </div>
                      </div>

                      <div className="flex gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-300">
                          <Icon name="heart" className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white">
                            {formatCount(Number(featured.like_count ?? 0))}{" "}
                            {Number(featured.like_count ?? 0) === 1 ? "reader likes it" : "readers like it"}
                          </p>
                          <p className="mt-1 text-[11px] leading-5 text-slate-400">
                            {Number(featured.like_count ?? 0) > 0
                              ? "A strong signal that this story is connecting with readers."
                              : "A new creator story ready to be discovered."}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 rounded-2xl border border-white/[0.07] bg-gradient-to-br from-blue-500/10 to-cyan-400/[0.03] p-3">
                      <div className="flex items-center gap-3">
                        <FypAvatar profile={featured.creator} name={creatorDisplayName(featured)} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-white">{creatorDisplayName(featured)}</p>
                          <p className="truncate text-[11px] text-slate-400">
                            {featured.creator?.username ? `@${featured.creator.username}` : "ReadIt creator"}
                          </p>
                        </div>
                        {featured.creator?.username && (
                          <Link
                            href={`/u/${encodeURIComponent(featured.creator.username)}`}
                            aria-label={`View ${creatorDisplayName(featured)}'s profile`}
                            className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/[0.09] hover:text-white"
                          >
                            <Icon name="arrow-right" className="h-4 w-4" />
                          </Link>
                        )}
                      </div>
                      <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-slate-400">
                        <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        Published by a ReadIt community member. Only user-published books appear on the FYP.
                      </p>
                    </div>
                  </aside>
                </section>

                <section className="mt-9" aria-labelledby="fyp-feed-heading">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 id="fyp-feed-heading" className="text-xl font-black tracking-tight text-white sm:text-2xl">
                          More on your <span className="text-blue-300">FYP feed</span>
                        </h2>
                        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                          {selectedFilterLabel}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-slate-500">
                        {feedBooks.length > 0
                          ? "Keep exploring what ReadIt readers are loving right now."
                          : "This is the only creator book in this view right now."}
                      </p>
                    </div>
                    {feedBooks.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setShowAll((current) => !current)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-blue-300 transition hover:text-blue-200"
                      >
                        {showAll ? "Show less" : `Show all ${feedBooks.length}`}
                        <Icon name="arrow-right" className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {displayedFeed.length > 0 ? (
                    <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {displayedFeed.map((book) => {
                        const isSaved = savedWorkIds.has(book.id);
                        const ratingCount = Number(book.rating_count ?? 0) || 0;
                        const ratingValue = Number(book.rating_avg ?? 0) || 0;
                        const likeCount = Number(book.like_count ?? 0) || 0;

                        return (
                          <article
                            key={book.id}
                            className="group flex gap-4 rounded-2xl border border-white/10 bg-[#0b1b32]/70 p-3 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] transition duration-300 hover:-translate-y-0.5 hover:border-blue-400/35 hover:bg-[#10243f] hover:shadow-[0_28px_60px_-28px_rgba(37,99,235,0.55)]"
                          >
                            <Link
                              href={`/works/${book.id}`}
                              className="relative block w-20 shrink-0 self-start transition duration-500 group-hover:scale-[1.025] sm:w-24"
                              aria-label={`View ${book.title}`}
                            >
                              <FypBookCover book={book} className="aspect-[2/3] w-full" />
                            </Link>

                            <div className="flex min-w-0 flex-1 flex-col">
                              <div className="flex items-start justify-between gap-2">
                                <span className="inline-flex items-center gap-1 rounded-full border border-blue-400/15 bg-blue-500/10 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.14em] text-blue-200">
                                  <Icon name="fire" className="h-3 w-3" />
                                  {filterTag(book, filter)}
                                </span>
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
                                  className={`shrink-0 rounded-lg border p-1.5 transition disabled:cursor-wait disabled:opacity-60 ${
                                    isSaved
                                      ? "border-blue-400/30 bg-blue-500/15 text-blue-200"
                                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-blue-400/30 hover:bg-white/[0.08] hover:text-white"
                                  }`}
                                >
                                  <Icon name="bookmark" className="h-3.5 w-3.5" filled={isSaved} />
                                </button>
                              </div>

                              <h3 className="mt-2 line-clamp-2 text-sm font-bold leading-snug text-white transition group-hover:text-blue-200 sm:text-[15px]">
                                <Link href={`/works/${book.id}`}>{book.title}</Link>
                              </h3>
                              <p className="mt-1 line-clamp-1 text-[11px] text-slate-400">
                                {authorDisplayName(book)}
                              </p>

                              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                                {ratingCount > 0 ? (
                                  <span className="inline-flex items-center gap-1">
                                    <Icon name="star" className="h-3.5 w-3.5 text-amber-400" filled />
                                    <span className="font-semibold text-slate-200">{ratingValue.toFixed(1)}</span>
                                    <span className="text-slate-500">({formatCount(ratingCount)})</span>
                                  </span>
                                ) : (
                                  <span className="text-slate-500">New arrival</span>
                                )}
                                <span className="inline-flex items-center gap-1">
                                  <Icon name="heart" className="h-3.5 w-3.5 text-rose-400" filled={likeCount > 0} />
                                  {formatCount(likeCount)}
                                </span>
                              </div>

                              <div className="mt-auto flex items-center gap-2 pt-3">
                                <Link
                                  href={`/works/${book.id}/read`}
                                  className="flex-1 rounded-lg bg-blue-600 px-2.5 py-2 text-center text-[11px] font-semibold text-white transition hover:bg-blue-500"
                                >
                                  Read
                                </Link>
                                <Link
                                  href={`/works/${book.id}`}
                                  className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-[11px] font-semibold text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
                                >
                                  Details
                                </Link>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-5 flex flex-col items-start justify-between gap-4 rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-5 sm:flex-row sm:items-center">
                      <div>
                        <p className="text-sm font-semibold text-white">More creator stories are on the way.</p>
                        <p className="mt-1 text-xs leading-5 text-slate-400">
                          Try another filter, or share your own book with the ReadIt community.
                        </p>
                      </div>
                      <Link
                        href="/upload"
                        className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/[0.09]"
                      >
                        <Icon name="upload" className="h-4 w-4" />
                        Upload a book
                      </Link>
                    </div>
                  )}
                </section>

                <section className="mt-10 overflow-hidden rounded-[28px] border border-blue-400/15 bg-gradient-to-r from-blue-600/20 via-[#0b1b32]/80 to-cyan-500/10 p-6 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-7">
                  <div className="flex items-start gap-4">
                    <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-blue-300 sm:flex">
                      <Icon name="sparkles" className="h-6 w-6" />
                    </span>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-300">Creator spotlight</p>
                      <h2 className="mt-1.5 text-xl font-black tracking-tight text-white sm:text-2xl">
                        Your story could be next on the FYP.
                      </h2>
                      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
                        Upload your book, share it with the ReadIt community, and let readers discover it through likes,
                        ratings, and word of mouth.
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/upload"
                    className="mt-5 inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-bold text-white shadow-[0_16px_38px_-16px_rgba(249,115,22,0.95)] transition hover:bg-orange-500 sm:mt-0"
                  >
                    <Icon name="upload" className="h-4 w-4" />
                    Share your book
                  </Link>
                </section>
              </>
            )}
      </main>
    </div>
  );
}
