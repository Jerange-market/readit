"use client";

import Link from "next/link";
import Image from "next/image";
import { useParams, usePathname } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Suspense } from "react";
import BookReportForm from "../../components/BookReportForm";
import VerifiedBadge from "../../components/VerifiedBadge";
import {
  DEFAULT_READER_PREFERENCES,
  READER_PREFERENCES_STORAGE_KEY,
  loadReaderPreferences,
  saveReaderPreferences,
  type ReaderPreferences,
  type ReaderTheme,
} from "../../lib/appPreferences";
import { normalizeReaderText } from "../../lib/bookFormatting";
import { paginateFixedBook, type FixedBookPage } from "../../lib/fixedBookLayout";
import {
  DEFAULT_STORY_VOICE_SELECTION,
  createStoryUtterance,
  getStoryDeviceVoiceOptions,
  getStoryVoiceDescription,
  getStoryVoiceLabel,
  getStoryVoicePresetOptions,
  loadStoryVoiceSelection,
  saveStoryVoiceSelection,
} from "../../lib/storyVoices";
import { supabase } from "../../supabase";
import { friendlyErrorMessage, showErrorToast, showToast } from "../../lib/toast";

type Work = {
  id: string;
  title: string;
  author_display: string | null;
  description: string | null;
  uploaded_by: string | null;
  rating_avg: number;
  rating_count: number;
  like_count: number;
  tts_allowed: boolean;
  cover_url: string | null;
  section: string | null;
  source_type?: string | null;
  external_source?: string | null;
  external_id?: string | null;
  isbn_10?: string | null;
  isbn_13?: string | null;
  publisher?: string | null;
  published_year?: number | null;
  page_count?: number | null;
  language?: string | null;
  subjects?: string[] | null;
  external_url?: string | null;
  imported_by?: string | null;
  cover_source?: string | null;
  cover_attribution?: string | null;
};

type BookEdition = {
  id: string;
  work_id: string;
  title: string;
  subtitle: string | null;
  publisher: string | null;
  published_year: number | null;
  isbn_10: string | null;
  isbn_13: string | null;
  page_count: number | null;
  language: string | null;
  format: string | null;
  cover_url?: string | null;
  external_source?: string | null;
  external_id?: string | null;
  cover_source?: string | null;
  cover_attribution?: string | null;
};

type WorkAuthor = {
  id: string;
  name: string;
  bio: string | null;
  photo_url: string | null;
  birth_date: string | null;
  death_date: string | null;
  external_source: string | null;
  external_id: string | null;
  website: string | null;
  wikidata_id: string | null;
};

type WorkAuthorLink = {
  role: string;
  position: number;
  author: WorkAuthor;
};

type BookLink = {
  id: string;
  work_id: string;
  type: "read" | "buy" | "library";
  provider: string;
  url: string;
  label: string | null;
  sort_order: number;
};

type Chapter = {
  id: string;
  order_index: number;
  title: string | null;
};

type Page = {
  id: string;
  chapter_id: string;
  order_index: number;
  content_html: string;
};

type Review = {
  id: string;
  user_id: string;
  rating: number;
  body: string | null;
  created_at: string;
};

type ReviewerProfile = {
  user_id: string;
  username: string;
  display_name: string | null;
  is_verified?: boolean | null;
};

type SpeechPlayback = "idle" | "playing" | "paused";
type PageTurnDirection = "next" | "previous";

const bookLinkTypes: { value: BookLink["type"]; label: string }[] = [
  { value: "read", label: "Read online" },
  { value: "library", label: "Find at a library" },
  { value: "buy", label: "Buy" },
];

const fontSizes = ["text-base", "text-lg", "text-xl", "text-2xl"];

function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function extractText(html: string) {
  const document = new DOMParser().parseFromString(html, "text/html");
  return normalizeReaderText(document.body.textContent ?? "");
}

function renderReaderParagraphs(text: string) {
  return text
    .split(/\n{2,}/u)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph, index) => (
      <p key={index} className="whitespace-pre-wrap">{paragraph}</p>
    ));
}

function WorkReaderContent() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const workId = params.id;
  const readerMode = pathname.endsWith("/read");
  const [work, setWork] = useState<Work | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [pages, setPages] = useState<Page[]>([]);
  const [editions, setEditions] = useState<BookEdition[]>([]);
  const [workAuthors, setWorkAuthors] = useState<WorkAuthorLink[]>([]);
  const [bookLinks, setBookLinks] = useState<BookLink[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageTurnDirection, setPageTurnDirection] = useState<PageTurnDirection | null>(null);
  const [fontSize, setFontSize] = useState(DEFAULT_READER_PREFERENCES.fontSize);
  const [readerTheme, setReaderTheme] = useState<ReaderTheme>(DEFAULT_READER_PREFERENCES.theme);
  const [serifText, setSerifText] = useState(DEFAULT_READER_PREFERENCES.serif);
  const [readerPreferencesReady, setReaderPreferencesReady] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [isModerator, setIsModerator] = useState(false);
  const [activeAccount, setActiveAccount] = useState(false);
  const [liked, setLiked] = useState(false);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ReviewerProfile>>({});
  const [creatorProfile, setCreatorProfile] = useState<ReviewerProfile | null>(null);
  const [rating, setRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const [savingReview, setSavingReview] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [linkType, setLinkType] = useState<BookLink["type"]>("read");
  const [linkProvider, setLinkProvider] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [savingLink, setSavingLink] = useState(false);
  const [removingLinkId, setRemovingLinkId] = useState<string | null>(null);
  const [speechPlayback, setSpeechPlayback] = useState<SpeechPlayback>("idle");
  const [storyVoice, setStoryVoice] = useState(DEFAULT_STORY_VOICE_SELECTION);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [readerBox, setReaderBox] = useState<{ width: number; height: number } | null>(null);
  const [savedProgressPageId, setSavedProgressPageId] = useState<string | null>(null);
  const progressSaveQueue = useRef(Promise.resolve());
  const progressRestored = useRef(false);
  const readerSpreadRef = useRef<HTMLDivElement | null>(null);
  const speechUtterance = useRef<SpeechSynthesisUtterance | null>(null);
  const pageTurnTimer = useRef<number | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const displayPages = useMemo<FixedBookPage[]>(() => {
    if (!readerMode || chapters.length === 0 || pages.length === 0 || typeof DOMParser === "undefined") {
      return pages.map((page) => ({
        chapterId: page.chapter_id,
        chapterTitle: chapters.find((chapter) => chapter.id === page.chapter_id)?.title ?? "",
        text: typeof DOMParser === "undefined" ? "" : extractText(page.content_html),
        continuation: false,
        sourcePageId: page.id,
      }));
    }
    const chapterMap = new Map<string, { title: string; parts: string[]; sourcePageIds: Array<{ start: number; end: number; id: string }>; offset: number }>();
    for (const chapter of chapters) {
      chapterMap.set(chapter.id, { title: chapter.title ?? "", parts: [], sourcePageIds: [], offset: 0 });
    }
    for (const page of pages) {
      const chapter = chapterMap.get(page.chapter_id);
      if (!chapter) continue;
      const text = extractText(page.content_html);
      const start = chapter.offset;
      chapter.parts.push(text);
      chapter.sourcePageIds.push({ start, end: start + text.length + 2, id: page.id });
      chapter.offset = start + text.length + 2;
    }
    const fixedChapters = chapters
      .map((chapter) => {
        const entry = chapterMap.get(chapter.id);
        return {
          id: chapter.id,
          title: chapter.title ?? "",
          text: entry?.parts.join("\n\n") ?? "",
          sourcePageIds: entry?.sourcePageIds ?? [],
        };
      });
    return paginateFixedBook(fixedChapters, {
      maxWidth: Math.max(160, (readerBox?.width ?? 420) - 8),
      maxHeight: Math.max(180, (readerBox?.height ?? 420) - 16),
      lineHeight: 34,
      paragraphGap: 20,
      fontSize: [16, 18, 20, 24][fontSize] ?? 16,
      serif: serifText,
    });
  }, [chapters, fontSize, pages, readerBox, readerMode, serifText]);

  useEffect(() => {
    if (displayPages.length === 0 || pageIndex < displayPages.length) return;
    const timer = window.setTimeout(() => setPageIndex(displayPages.length - 1), 0);
    return () => window.clearTimeout(timer);
  }, [displayPages.length, pageIndex]);

  useEffect(() => {
    if (!readerMode || !savedProgressPageId || displayPages.length === 0 || progressRestored.current) return;
    const index = displayPages.findIndex((page) => page.sourcePageId === savedProgressPageId);
    const timer = window.setTimeout(() => {
      if (progressRestored.current) return;
      if (index >= 0) setPageIndex(index);
      progressRestored.current = true;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [displayPages, readerMode, savedProgressPageId]);

  useEffect(() => {
    if (!readerMode || !loaded) return;
    const element = readerSpreadRef.current;
    if (!element) return;
    const updateSize = () => {
      const articles = element.querySelectorAll("article");
      const article = articles[articles.length - 1];
      const twoColumn = window.matchMedia("(min-width: 768px)").matches;
      const wide = window.matchMedia("(min-width: 1024px)").matches;
      const horizontalPadding = twoColumn ? (wide ? 96 : 72) : 56;
      const verticalChrome = wide ? 260 : 220;
      const width = article ? article.clientWidth : (twoColumn ? element.clientWidth / 2 : element.clientWidth) - horizontalPadding;
      const height = article ? article.clientHeight : element.clientHeight - verticalChrome;
      if (width > 0 && height > 0) {
        const nextWidth = Math.round(width - 8);
        const nextHeight = Math.round(height - 16);
        setReaderBox((current) => {
          if (current && current.width === nextWidth && current.height === nextHeight) return current;
          if (current && Math.abs(current.height - nextHeight) <= 24) {
            return { width: nextWidth, height: Math.min(current.height, nextHeight) };
          }
          return { width: nextWidth, height: nextHeight };
        });
      }
    };
    updateSize();
    const settleTimer = window.setTimeout(updateSize, 120);
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateSize);
      return () => {
        window.clearTimeout(settleTimer);
        window.removeEventListener("resize", updateSize);
      };
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => {
      window.clearTimeout(settleTimer);
      observer.disconnect();
    };
  }, [loaded, readerMode, fontSize, serifText]);

  const currentPage = displayPages[pageIndex];
  const pageText = currentPage?.text ?? "";
  const facingPage = displayPages[pageIndex - 1];
  const facingPageText = facingPage?.text ?? "";
  const sortedBookLinks = useMemo(
    () => [...bookLinks].sort((a, b) => a.sort_order - b.sort_order || a.provider.localeCompare(b.provider)),
    [bookLinks],
  );
  const ownWork = Boolean(userId && work?.uploaded_by === userId);
  const externalRecord = work?.source_type === "external_catalog";
  const externalSourceLabel = work?.external_source === "googlebooks"
    ? "Google Books"
    : work?.external_source === "openlibrary"
      ? "Open Library"
      : "Global catalog";
  const externalReadUrl = useMemo(() => {
    if (!work) return null;
    if (work.external_url && isHttpUrl(work.external_url)) return work.external_url;
    if (!work.external_id) return null;
    if (work.external_source === "openlibrary") {
      return `https://openlibrary.org/works/${encodeURIComponent(work.external_id)}`;
    }
    if (work.external_source === "googlebooks") {
      return `https://books.google.com/books?id=${encodeURIComponent(work.external_id)}`;
    }
    return null;
  }, [work]);

  const refreshWorkAggregates = useCallback(async () => {
    const { data: refreshedWork, error: refreshError } = await supabase
      .from("works").select("rating_avg, rating_count, like_count")
      .eq("id", workId).maybeSingle();
    if (refreshError) {
      showErrorToast(refreshError.message, "Could not refresh book details.");
      return;
    }
    if (refreshedWork) setWork((current) => current ? { ...current, ...refreshedWork } : current);
  }, [workId]);

  const loadReviews = useCallback(async (isActive: () => boolean = () => true) => {
    const { data, error: reviewError } = await supabase
      .from("reviews")
      .select("id, user_id, rating, body, created_at")
      .eq("work_id", workId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (reviewError) {
      if (isActive()) showErrorToast(reviewError.message, "Could not load reviews.");
      return;
    }

    const reviewRows = (data ?? []) as Review[];
    if (!isActive()) return;
    setReviews(reviewRows);
    const userIds = [...new Set(reviewRows.map((review) => review.user_id))];
    if (userIds.length === 0) {
      setProfiles({});
      return;
    }
    const { data: profileRows, error: profilesError } = await supabase
      .from("profiles")
      .select("user_id, username, display_name, is_verified")
      .in("user_id", userIds);
    if (profilesError) {
      if (isActive()) showErrorToast(profilesError.message, "Could not load reviewer profiles.");
      return;
    }
    if (!isActive()) return;
    const profileMap: Record<string, ReviewerProfile> = {};
    for (const profile of (profileRows ?? []) as ReviewerProfile[]) {
      profileMap[profile.user_id] = profile;
    }
    setProfiles(profileMap);
  }, [workId]);

  useEffect(() => {
    let active = true;

    const loadWork = async () => {
      setLoaded(false);
      setPageIndex(0);
      setSavedProgressPageId(null);
      progressRestored.current = false;
      setReaderBox(null);
      setPageTurnDirection(null);
      if (pageTurnTimer.current !== null) window.clearTimeout(pageTurnTimer.current);
      setError("");
      setEditions([]);
      setWorkAuthors([]);
      setBookLinks([]);
      setCreatorProfile(null);
      setIsModerator(false);
      setEditingLinkId(null);

      const { data: workData, error: workError } = await supabase
        .from("works")
        .select("*")
        .eq("id", workId)
        .maybeSingle();
      if (!active) return;
      if (workError) {
        setError(friendlyErrorMessage(workError.message, "This book could not be loaded."));
        setLoaded(true);
        return;
      }
      if (!workData) {
        setError("This book is unavailable.");
        setLoaded(true);
        return;
      }
      const loadedWork = workData as Work;
      setWork(loadedWork);
      const externalCatalogRecord = loadedWork.source_type === "external_catalog";
      let pageList: Page[] = [];

      if (!readerMode && loadedWork.uploaded_by) {
        const { data: creatorData, error: creatorError } = await supabase
          .from("profiles")
          .select("user_id, username, display_name, is_verified")
          .eq("user_id", loadedWork.uploaded_by)
          .maybeSingle();
        if (!active) return;
        if (creatorError) {
          console.error("Could not load creator profile:", creatorError.message);
          setCreatorProfile(null);
        } else {
          setCreatorProfile(creatorData ? creatorData as ReviewerProfile : null);
        }
      }

      if (!readerMode) {
        const [editionsResult, authorsResult, linksResult] = await Promise.all([
          supabase.from("editions")
            .select("id, work_id, title, subtitle, publisher, published_year, isbn_10, isbn_13, page_count, language, format, cover_url, external_source, external_id, cover_source, cover_attribution")
            .eq("work_id", workId)
            .order("published_year", { ascending: false, nullsFirst: false }),
          supabase.from("work_authors")
            .select("role, position, author:authors(id, name, bio, photo_url, birth_date, death_date, external_source, external_id, website, wikidata_id)")
            .eq("work_id", workId)
            .order("position"),
          supabase.from("book_links")
            .select("id, work_id, type, provider, url, label, sort_order")
            .eq("work_id", workId)
            .order("type")
            .order("sort_order")
            .order("provider"),
        ]);
        if (!active) return;

        const catalogErrors = [
          editionsResult.error?.message,
          authorsResult.error?.message,
          linksResult.error?.message,
        ].filter((message): message is string => Boolean(message));
        const linkRows = (linksResult.data ?? []) as BookLink[];
        const safeLinks = linkRows.filter((link) => isHttpUrl(link.url));
        if (safeLinks.length !== linkRows.length) {
          showToast("Some curated links were hidden because they do not use a valid HTTP or HTTPS address.", { tone: "info" });
        }
        if (catalogErrors.length > 0) {
          showErrorToast(catalogErrors.join(" "), "Some book details could not be loaded. Please refresh and try again.");
        }

        type AuthorJoinRow = {
          role: string;
          position: number;
          author: WorkAuthor | WorkAuthor[] | null;
        };
        const authorLinks: WorkAuthorLink[] = ((authorsResult.data ?? []) as unknown as AuthorJoinRow[])
          .map((row) => ({
            role: row.role,
            position: row.position,
            author: Array.isArray(row.author) ? row.author[0] ?? null : row.author,
          }))
          .filter((row): row is WorkAuthorLink => Boolean(row.author));

        setEditions((editionsResult.data ?? []) as BookEdition[]);
        setWorkAuthors(authorLinks);
        setBookLinks(safeLinks);
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        showErrorToast(authError.message, "Could not check your sign-in state.");
      }
      const user = authData.user;
      setUserId(user?.id ?? null);
      if (user) {
        const { data: isActive, error: statusError } = await supabase.rpc("is_active_readit_user");
        if (!active) return;
        if (statusError) {
          console.error("Could not check account status:", statusError.message);
          setActiveAccount(false);
        } else {
          setActiveAccount(Boolean(isActive));
        }
      } else {
        setActiveAccount(false);
      }

      if (user && !readerMode) {
        const { data: moderatorData, error: moderatorError } = await supabase.rpc("is_readit_moderator");
        if (!active) return;
        if (moderatorError) {
          showErrorToast(moderatorError.message, "Could not verify moderator access.");
        } else {
          setIsModerator(Boolean(moderatorData));
        }
      }

      if (externalCatalogRecord) {
        setChapters([]);
        setPages([]);
      } else {
        const { data: chapterRows, error: chaptersError } = await supabase
          .from("chapters")
          .select("id, order_index, title")
          .eq("work_id", workId)
          .order("order_index");
        if (!active) return;
        if (chaptersError) {
          setError(friendlyErrorMessage(chaptersError.message, "Could not load this book's chapters."));
          setLoaded(true);
          return;
        }
        const chapterList = (chapterRows ?? []) as Chapter[];
        setChapters(chapterList);

        if (chapterList.length === 0) {
          setError("This book does not have any chapters yet.");
          if (!readerMode) {
            showToast("The reader is not available for this book yet.", { tone: "info" });
          }
          setLoaded(true);
          return;
        }

        const { data: pageRows, error: pagesError } = await supabase
          .from("pages")
          .select("id, chapter_id, order_index, content_html")
          .in("chapter_id", chapterList.map((chapter) => chapter.id))
          .order("order_index");
        if (!active) return;
        if (pagesError) {
          setError(friendlyErrorMessage(pagesError.message, "Could not load this book's pages."));
          setLoaded(true);
          return;
        }
        const chapterOrder = new Map(chapterList.map((chapter, index) => [chapter.id, index]));
        pageList = ((pageRows ?? []) as Page[]).sort((a, b) => {
          return (chapterOrder.get(a.chapter_id) ?? 0) - (chapterOrder.get(b.chapter_id) ?? 0)
            || a.order_index - b.order_index;
        });
        setPages(pageList);
        if (!readerMode && pageList.length === 0) {
          showToast("The reader is not available for this book yet.", { tone: "info" });
        }
      }

      if (user) {
        const [progressResult, likeResult] = await Promise.all([
          supabase.from("reading_progress").select("page_id")
            .eq("user_id", user.id).eq("work_id", workId).maybeSingle(),
          supabase.from("likes").select("id")
            .eq("user_id", user.id).eq("work_id", workId).maybeSingle(),
        ]);
        if (!active) return;
        if (progressResult.error || likeResult.error) {
          showErrorToast(
            progressResult.error?.message ?? likeResult.error?.message ?? "",
            "Could not load your reading state.",
          );
        }
        setSavedProgressPageId(progressResult.data?.page_id ?? null);
        setLiked(Boolean(likeResult.data));

        const { data: ownReview, error: ownReviewError } = await supabase
          .from("reviews")
          .select("rating, body")
          .eq("work_id", workId).eq("user_id", user.id).maybeSingle();
        if (!active) return;
        if (ownReviewError) showErrorToast(ownReviewError.message, "Could not load your review.");
        if (ownReview) {
          setRating(ownReview.rating);
          setReviewBody(ownReview.body ?? "");
        }
      }

      await loadReviews(() => active);
      if (!active) return;
      setLoaded(true);
    };

    void loadWork();
    return () => {
      active = false;
    };
  }, [loadReviews, readerMode, workId]);

  useEffect(() => {
    if (!readerMode || !loaded || !userId || !activeAccount || !work || !currentPage || displayPages.length === 0) return;
    const chapter = chapters.find((item) => item.id === currentPage.chapterId);
    if (!chapter) return;
    const sourcePageId = currentPage.sourcePageId ?? pages[0]?.id ?? null;

    progressSaveQueue.current = progressSaveQueue.current.then(async () => {
      const { error: saveError } = await supabase.from("reading_progress").upsert({
        user_id: userId,
        work_id: work.id,
        chapter_id: chapter.id,
        page_id: sourcePageId,
        percent_complete: ((pageIndex + 1) / displayPages.length) * 100,
        last_read_at: new Date().toISOString(),
      }, { onConflict: "user_id,work_id" });
      if (saveError) showErrorToast(saveError.message, "Could not save your reading progress.");
    });
  }, [activeAccount, chapters, currentPage, displayPages.length, loaded, pageIndex, pages, readerMode, userId, work]);

  useEffect(() => {
    if (!readerMode || !loaded || !userId || !activeAccount || !work || pages.length === 0) return;

    let active = true;
    let visible = document.visibilityState === "visible";
    let lastTick = Date.now();
    let elapsedMilliseconds = 0;
    let saving = false;

    const saveElapsedTime = async (now: number, savePartial: boolean) => {
      const seconds = Math.min(3600, Math.floor(elapsedMilliseconds / 1000));
      if (saving || seconds < 1 || (!savePartial && seconds < 60)) return;
      elapsedMilliseconds -= seconds * 1000;
      saving = true;
      const { error: saveError } = await supabase.from("reading_sessions").insert({
        user_id: userId,
        work_id: work.id,
        started_at: new Date(now - seconds * 1000).toISOString(),
        duration_seconds: seconds,
      });
      saving = false;
      if (saveError) {
        elapsedMilliseconds += seconds * 1000;
        if (active) showErrorToast(saveError.message, "Could not save your reading activity.");
        else console.error("Could not save reading activity:", saveError.message);
      }
    };

    const updateTime = () => {
      const now = Date.now();
      if (visible) elapsedMilliseconds += now - lastTick;
      lastTick = now;
      void saveElapsedTime(now, false);
    };

    const onVisibilityChange = () => {
      const now = Date.now();
      if (visible) elapsedMilliseconds += now - lastTick;
      lastTick = now;
      visible = document.visibilityState === "visible";
      if (!visible) void saveElapsedTime(now, true);
    };

    const interval = window.setInterval(updateTime, 60_000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      const now = Date.now();
      if (visible) elapsedMilliseconds += now - lastTick;
      visible = false;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearInterval(interval);
      void saveElapsedTime(now, true);
      active = false;
    };
  }, [activeAccount, loaded, pages.length, readerMode, userId, work]);

  const toggleLike = async () => {
    if (!userId) {
      showErrorToast("Sign in to like books.");
      return;
    }
    if (!activeAccount) {
      showErrorToast("Your account must be active to like books.");
      return;
    }
    if (ownWork) {
      showErrorToast("You cannot like your own work.");
      return;
    }
    const result = liked
      ? await supabase.from("likes").delete().eq("user_id", userId).eq("work_id", workId)
      : await supabase.from("likes").insert({ user_id: userId, work_id: workId });
    if (result.error) {
      showErrorToast(result.error.message, "Could not update this like.");
      return;
    }
    setLiked(!liked);
    setWork((current) => current
      ? { ...current, like_count: current.like_count + (liked ? -1 : 1) }
      : current);
  };

  const resetBookLinkForm = () => {
    setEditingLinkId(null);
    setLinkType("read");
    setLinkProvider("");
    setLinkUrl("");
    setLinkLabel("");
  };

  const saveBookLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!work || !isModerator) {
      showErrorToast("Only moderators can manage curated book links.");
      return;
    }

    const provider = linkProvider.trim();
    const url = linkUrl.trim();
    const label = linkLabel.trim();
    if (provider.length < 1 || provider.length > 80) {
      showErrorToast("Provider names must be between 1 and 80 characters.");
      return;
    }
    if (url.length > 1000 || !isHttpUrl(url)) {
      showErrorToast("Enter a valid link beginning with http:// or https://.");
      return;
    }
    if (label.length > 200) {
      showErrorToast("Link labels must be 200 characters or fewer.");
      return;
    }

    setSavingLink(true);
    const values = {
      work_id: work.id,
      type: linkType,
      provider,
      url,
      label: label || null,
    };
    const result = editingLinkId
      ? await supabase.from("book_links")
        .update(values)
        .eq("id", editingLinkId)
        .eq("work_id", work.id)
        .select("id, work_id, type, provider, url, label, sort_order")
        .single()
      : await supabase.from("book_links")
        .insert(values)
        .select("id, work_id, type, provider, url, label, sort_order")
        .single();
    setSavingLink(false);
    if (result.error) {
      showErrorToast(result.error.message, "Could not save this curated link.");
      return;
    }

    const savedLink = result.data as BookLink;
    setBookLinks((current) => [
      ...current.filter((link) => link.id !== savedLink.id),
      savedLink,
    ]);
    showToast(editingLinkId ? "Curated link updated." : "Curated link added.");
    resetBookLinkForm();
  };

  const editBookLink = (link: BookLink) => {
    setEditingLinkId(link.id);
    setLinkType(link.type);
    setLinkProvider(link.provider);
    setLinkUrl(link.url);
    setLinkLabel(link.label ?? "");
  };

  const removeBookLink = async (link: BookLink) => {
    if (!isModerator || !work) {
      showErrorToast("Only moderators can manage curated book links.");
      return;
    }
    if (!window.confirm(`Remove the curated link “${link.label || link.provider}”?`)) return;

    setRemovingLinkId(link.id);
    const { error: removeError } = await supabase.from("book_links")
      .delete()
      .eq("id", link.id)
      .eq("work_id", work.id);
    setRemovingLinkId(null);
    if (removeError) {
      showErrorToast(removeError.message, "Could not remove this curated link.");
      return;
    }

    setBookLinks((current) => current.filter((item) => item.id !== link.id));
    if (editingLinkId === link.id) resetBookLinkForm();
    showToast("Curated link removed.");
  };

  const saveReview = async () => {
    if (!userId) {
      showErrorToast("Sign in to rate or review books.");
      return;
    }
    if (!activeAccount) {
      showErrorToast("Your account must be active to rate or review books.");
      return;
    }
    if (ownWork) {
      showErrorToast("You cannot rate or review your own work.");
      return;
    }
    if (reviewBody.length > 5000) {
      showErrorToast("Reviews must be 5,000 characters or fewer.");
      return;
    }
    setSavingReview(true);
    const { error: saveError } = await supabase.from("reviews").upsert({
      work_id: workId,
      user_id: userId,
      rating,
      body: reviewBody.trim() || null,
      deleted_at: null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "work_id,user_id" });
    setSavingReview(false);
    if (saveError) {
      showErrorToast(saveError.message, "Could not save your rating and review.");
      return;
    }
    showToast("Your rating and review were saved.");
    await loadReviews();
    await refreshWorkAggregates();
  };

  const saveSelectedQuote = async () => {
    if (!userId) {
      showErrorToast("Sign in to save quotes to your library.");
      return;
    }
    if (!activeAccount) {
      showErrorToast("Your account must be active to save quotes to your library.");
      return;
    }
    const quoteText = window.getSelection()?.toString().trim() ?? "";
    if (!quoteText) {
      showErrorToast("Select a passage on the page before saving a quote.");
      return;
    }
    if (quoteText.length > 2000) {
      showErrorToast("Quotes must be 2,000 characters or fewer.");
      return;
    }
    const { error: quoteError } = await supabase.from("saved_quotes").insert({
      user_id: userId,
      work_id: workId,
      quote_text: quoteText,
    });
    if (quoteError) {
      showErrorToast(quoteError.message, "Could not save this quote.");
      return;
    }
    showToast("Quote saved to My Library.");
  };

  const deleteReview = async () => {
    if (!userId) return;
    const { error: deleteError } = await supabase.from("reviews")
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("work_id", workId).eq("user_id", userId);
    if (deleteError) {
      showErrorToast(deleteError.message, "Could not remove your review.");
      return;
    }
    setReviewBody("");
    showToast("Your review was removed.");
    await loadReviews();
    await refreshWorkAggregates();
  };

  const toggleSpeech = () => {
    if (!("speechSynthesis" in window)) {
      showErrorToast("Text-to-speech is not supported in this browser.");
      return;
    }
    if (speechPlayback === "playing") {
      window.speechSynthesis.pause();
      setSpeechPlayback("paused");
      return;
    }

    if (speechPlayback === "paused") {
      window.speechSynthesis.resume();
      setSpeechPlayback("playing");
      return;
    }

    if (!pageText) {
      showErrorToast("There is no text on this page to read aloud.");
      return;
    }

    const voices = availableVoices.length > 0 ? availableVoices : window.speechSynthesis.getVoices();
    const utterance = createStoryUtterance(pageText, storyVoice, voices, work?.language ?? "en");
    utterance.onstart = () => setSpeechPlayback("playing");
    utterance.onpause = () => setSpeechPlayback("paused");
    utterance.onresume = () => setSpeechPlayback("playing");
    utterance.onend = () => {
      if (speechUtterance.current !== utterance) return;
      speechUtterance.current = null;
      setSpeechPlayback("idle");
    };
    utterance.onerror = (event) => {
      if (speechUtterance.current !== utterance) return;
      speechUtterance.current = null;
      setSpeechPlayback("idle");
      if (event.error !== "canceled" && event.error !== "interrupted") {
        showErrorToast("Text-to-speech could not read this page.");
      }
    };
    speechUtterance.current = utterance;
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeech = () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    speechUtterance.current = null;
    setSpeechPlayback("idle");
  };

  const handleStoryVoiceChange = (value: string) => {
    setStoryVoice(value);
    saveStoryVoiceSelection(value);
    if (speechPlayback !== "idle") {
      stopSpeech();
      showToast("Voice changed. Press Play to continue with the new voice.", { tone: "info" });
    }
  };

  const turnPage = (direction: PageTurnDirection) => {
    if (pageTurnDirection || displayPages.length === 0) return;
    const nextIndex = direction === "next"
      ? Math.min(displayPages.length - 1, pageIndex + 1)
      : Math.max(0, pageIndex - 1);
    if (nextIndex === pageIndex) return;

    stopSpeech();
    setPageTurnDirection(direction);
    setPageIndex(nextIndex);
    pageTurnTimer.current = window.setTimeout(() => {
      setPageTurnDirection(null);
      pageTurnTimer.current = null;
    }, 660);
  };

  useEffect(() => {
    return () => {
      if (pageTurnTimer.current !== null) window.clearTimeout(pageTurnTimer.current);
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      speechUtterance.current = null;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
    const updateVoices = () => {
      if (active && synth) setAvailableVoices(synth.getVoices());
    };
    const timer = window.setTimeout(() => {
      if (!active) return;
      setStoryVoice(loadStoryVoiceSelection());
      updateVoices();
      synth?.addEventListener("voiceschanged", updateVoices);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      synth?.removeEventListener("voiceschanged", updateVoices);
    };
  }, []);

  useEffect(() => {
    const applyPreferences = (preferences: ReaderPreferences) => {
      setReaderTheme(preferences.theme);
      setFontSize(preferences.fontSize);
      setSerifText(preferences.serif);
      setReaderPreferencesReady(true);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === READER_PREFERENCES_STORAGE_KEY) applyPreferences(loadReaderPreferences());
    };

    applyPreferences(loadReaderPreferences());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!readerPreferencesReady) return;
    saveReaderPreferences({ theme: readerTheme, fontSize, serif: serifText });
  }, [fontSize, readerPreferencesReady, readerTheme, serifText]);

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      showErrorToast("Fullscreen is not available in this browser.");
    }
  };

  const chapterTitle = currentPage?.chapterTitle;
  const facingChapterTitle = facingPage?.chapterTitle;
  const currentChapterNumber = chapters.findIndex((chapter) => chapter.id === currentPage?.chapterId) + 1;
  const bodyFontClass = serifText ? "font-serif" : "font-sans";
  const readerThemeClasses = readerTheme === "night" ? {
    spread: "bg-[#0a192c]",
    leftPage: "bg-gradient-to-r from-[#0d2139] via-[#161f2e] to-[#09172a]",
    rightPage: "bg-gradient-to-l from-[#0d2139] via-[#161f2e] to-[#09172a]",
    border: "border-white/10",
    divider: "border-white/10",
    heading: "text-white",
    article: "text-slate-200",
    muted: "text-slate-400",
    accent: "text-blue-300",
    dot: "bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.9)]",
    spineLeft: "from-black/40 to-transparent",
    spineRight: "from-black/40 to-transparent",
    spineLine: "bg-white/10",
    veil: "bg-[#050d19]/55",
    title: "text-white",
    subtitle: "text-slate-400",
  } : {
    spread: "bg-[#e9dec9]",
    leftPage: "bg-gradient-to-r from-[#f7f0e2] via-[#f2ead8] to-[#e9dec9]",
    rightPage: "bg-gradient-to-l from-[#f7f0e2] via-[#f2ead8] to-[#e9dec9]",
    border: "border-[#c7b38e]",
    divider: "border-[#a58b64]/30",
    heading: "text-[#3d3020]",
    article: "text-[#382f22]",
    muted: "text-[#8a7658]",
    accent: "text-amber-800",
    dot: "bg-amber-700/50",
    spineLeft: "from-[#8b6a3e]/20 to-transparent",
    spineRight: "from-[#8b6a3e]/20 to-transparent",
    spineLine: "bg-[#a58b64]/35",
    veil: "bg-[#e9dec9]/70",
    title: "text-[#3d3020]",
    subtitle: "text-[#75634a]",
  };
  const readerControlClass = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.09] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-40";
  const storyVoicePresetOptions = getStoryVoicePresetOptions();
  const storyVoiceDeviceOptions = getStoryDeviceVoiceOptions(availableVoices);
  const storyVoiceLabel = getStoryVoiceLabel(storyVoice, availableVoices);
  const storyVoiceDescription = getStoryVoiceDescription(storyVoice, availableVoices);

  if (!loaded) {
    return (
      <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center gap-3 p-8 text-slate-100">
        <span aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-blue-400" />
        <p className="text-sm text-slate-300">Loading book...</p>
      </main>
    );
  }

  if (!work) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl p-8 text-slate-100">
        <section className="rounded-3xl border border-white/10 bg-[#161d29]/75 p-8 text-center shadow-[0_18px_44px_-32px_rgba(0,0,0,0.8)]">
          <h1 className="text-2xl font-black tracking-tight text-white">Book unavailable</h1>
          <p role="status" className="mt-3 text-sm leading-6 text-slate-400">
            {error || "This book could not be loaded right now."}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center justify-center rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_-14px_rgba(37,99,235,0.65)] transition hover:bg-blue-500"
          >
            Back to home
          </Link>
        </section>
      </main>
    );
  }

  if (readerMode) {
    if (!currentPage) {
      return (
        <main className="relative min-h-screen overflow-hidden bg-[#050d19] p-6 text-slate-100">
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute -left-40 -top-40 h-[32rem] w-[32rem] rounded-full bg-blue-700/20 blur-[130px]" />
            <div className="absolute -right-32 bottom-0 h-[28rem] w-[28rem] rounded-full bg-cyan-500/10 blur-[130px]" />
          </div>
          <div className="relative mx-auto max-w-3xl">
            <Link href={`/works/${work.id}`} className="text-sm font-semibold text-blue-300 transition hover:text-blue-200">
              ← Book details
            </Link>
            <div className="mt-10 rounded-[2rem] border border-white/10 bg-[#161d29]/80 p-8 text-center shadow-[0_36px_90px_-40px_rgba(0,0,0,0.95)] backdrop-blur">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-blue-400/20 bg-blue-500/10 text-blue-300">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
                  <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
                </svg>
              </span>
              <p role="status" className="mx-auto mt-5 max-w-xl text-sm leading-7 text-slate-300">
                {error || (externalRecord
                  ? "This is a metadata-only catalog record. It does not have readable pages in ReadIt yet."
                  : "This book does not have any readable pages yet.")}
              </p>
              <Link
                href={`/works/${work.id}`}
                className="mt-6 inline-flex items-center justify-center rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_-14px_rgba(37,99,235,0.65)] transition hover:bg-blue-500"
              >
                Back to book details
              </Link>
            </div>
          </div>
        </main>
      );
    }

    return (
      <main className="relative min-h-screen overflow-hidden bg-[#050d19] text-slate-100">
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -left-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-blue-700/20 blur-[130px]" />
          <div className="absolute -right-32 top-1/3 h-[30rem] w-[30rem] rounded-full bg-cyan-500/10 blur-[130px]" />
          <div className="absolute bottom-[-18rem] left-1/3 h-[30rem] w-[30rem] rounded-full bg-indigo-600/10 blur-[130px]" />
          <div
            className="absolute inset-0 opacity-[0.14]"
            style={{
              backgroundImage:
                "linear-gradient(rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.12) 1px, transparent 1px)",
              backgroundSize: "64px 64px",
            }}
          />
        </div>

        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#06111f]/90 shadow-[0_22px_50px_-34px_rgba(0,0,0,0.95)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href={`/works/${work.id}`}
                className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-blue-300 transition hover:text-blue-200"
              >
                <span aria-hidden="true">←</span>
                <span className="hidden sm:inline">Book details</span>
              </Link>
              <span aria-hidden="true" className="hidden h-5 w-px bg-white/10 sm:block" />
              <span className="hidden items-center gap-2 sm:inline-flex">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-cyan-400 text-white shadow-[0_8px_20px_-8px_rgba(59,130,246,0.95)]">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
                    <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
                  </svg>
                </span>
                <span className="text-base font-black tracking-tight text-white">
                  Read<span className="text-blue-400">It</span>
                </span>
              </span>
            </div>

            <div className="order-3 w-full min-w-0 text-center sm:order-none sm:w-auto sm:flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-blue-300">Preview</p>
              <p className="truncate text-sm font-semibold text-white">
                {work.title}
                <span className="font-normal text-slate-400"> · Page {pageIndex + 1} of {displayPages.length}</span>
              </p>
            </div>

            <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
              <div className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5">
                <button
                  type="button"
                  onClick={() => setFontSize((size) => Math.max(0, size - 1))}
                  disabled={fontSize === 0}
                  aria-label="Decrease font size"
                  title="Decrease font size"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-xs font-bold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                >
                  A−
                </button>
                <span aria-hidden="true" className="h-5 w-px bg-white/10" />
                <button
                  type="button"
                  onClick={() => setFontSize((size) => Math.min(fontSizes.length - 1, size + 1))}
                  disabled={fontSize === fontSizes.length - 1}
                  aria-label="Increase font size"
                  title="Increase font size"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-sm font-bold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                >
                  A+
                </button>
              </div>

              <button
                type="button"
                onClick={() => void saveSelectedQuote()}
                title="Select text on the page, then save it to My Library"
                className={readerControlClass}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z" />
                </svg>
                <span className="hidden md:inline">Save quote</span>
              </button>

              {work.tts_allowed && (
                <>
                  <label className="inline-flex items-center">
                    <span className="sr-only">Story reading voice</span>
                    <select
                      value={storyVoice}
                      onChange={(event) => handleStoryVoiceChange(event.target.value)}
                      aria-label="Story reading voice"
                      title={storyVoiceDescription}
                      className="h-9 max-w-[150px] rounded-lg border border-white/10 bg-white/[0.04] px-2 text-xs font-semibold text-slate-200 outline-none transition hover:bg-white/[0.09] focus-visible:ring-2 focus-visible:ring-blue-400"
                    >
                      <optgroup label="Narration presets">
                        {storyVoicePresetOptions.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </optgroup>
                      {storyVoiceDeviceOptions.length > 0 && (
                        <optgroup label="Device voices">
                          {storyVoiceDeviceOptions.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={toggleSpeech}
                    aria-label={speechPlayback === "playing" ? "Pause narration" : speechPlayback === "paused" ? "Resume narration" : "Play narration"}
                    aria-pressed={speechPlayback === "playing"}
                    title={speechPlayback === "playing" ? "Pause narration" : speechPlayback === "paused" ? "Resume narration" : "Play narration"}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-2.5 text-xs font-bold text-white shadow-[0_14px_30px_-16px_rgba(37,99,235,0.95)] transition hover:bg-blue-500"
                  >
                    {speechPlayback === "playing" ? (
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                        <rect x="7" y="5" width="3.5" height="14" rx="1" />
                        <rect x="13.5" y="5" width="3.5" height="14" rx="1" />
                      </svg>
                    ) : (
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                        <path d="m8 5 11 7-11 7V5Z" />
                      </svg>
                    )}
                    <span className="hidden sm:inline">{speechPlayback === "playing" ? "Pause" : speechPlayback === "paused" ? "Resume" : "Play"}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setSerifText((current) => !current)}
                aria-label={serifText ? "Switch to sans-serif text" : "Switch to serif text"}
                title={serifText ? "Switch to sans-serif text" : "Switch to serif text"}
                className={readerControlClass}
              >
                <span className={`text-base leading-none ${serifText ? "font-sans" : "font-serif"}`}>Aa</span>
              </button>

              <button
                type="button"
                onClick={() => setReaderTheme((current) => current === "night" ? "warm" : "night")}
                aria-label={readerTheme === "night" ? "Switch to warm page theme" : "Switch to night page theme"}
                title={readerTheme === "night" ? "Switch to warm page theme" : "Switch to night page theme"}
                className={readerControlClass}
              >
                {readerTheme === "night" ? (
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2.5v2M12 19.5v2M4.5 4.5l1.4 1.4M18.1 18.1l1.4 1.4M2.5 12h2M19.5 12h2M4.5 19.5l1.4-1.4M18.1 5.9l1.4-1.4" />
                  </svg>
                ) : (
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                className={readerControlClass}
              >
                {isFullscreen ? (
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
                  </svg>
                ) : (
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        </header>

        <div className="relative mx-auto flex max-w-[1500px] items-center gap-2 px-2 py-5 sm:gap-4 sm:px-6 sm:py-8">
          <button
            type="button"
            onClick={() => turnPage("previous")}
            disabled={pageIndex === 0 || pageTurnDirection !== null}
            aria-label="Previous page"
            className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-2xl text-slate-300 shadow-[0_14px_30px_-18px_rgba(0,0,0,0.9)] transition hover:bg-white/[0.09] hover:text-white disabled:cursor-not-allowed disabled:opacity-25 sm:flex"
          >
            ‹
          </button>

          <section
            aria-label={`Reading ${work.title}`}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") {
                event.preventDefault();
                turnPage("next");
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                turnPage("previous");
              }
            }}
            onTouchStart={(event) => {
              const touch = event.changedTouches[0];
              touchStart.current = { x: touch.clientX, y: touch.clientY };
            }}
            onTouchEnd={(event) => {
              const start = touchStart.current;
              touchStart.current = null;
              if (!start) return;
              const touch = event.changedTouches[0];
              const deltaX = touch.clientX - start.x;
              const deltaY = touch.clientY - start.y;
              if (Math.abs(deltaX) > 80 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4) {
                turnPage(deltaX < 0 ? "next" : "previous");
              }
            }}
            tabIndex={0}
            className="relative min-w-0 flex-1 rounded-[2rem] outline-none [perspective:1800px] focus-visible:ring-2 focus-visible:ring-blue-400/70 focus-visible:ring-offset-4 focus-visible:ring-offset-[#050d19]"
          >
            <div className="relative overflow-hidden rounded-[1.9rem] border border-white/10 bg-gradient-to-b from-[#0e2340] via-[#0a1a30] to-[#111927] p-2 shadow-[0_44px_110px_-38px_rgba(0,0,0,0.98)] [animation:readit-book-open_760ms_ease-out] sm:p-3">
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-6 top-1 h-px bg-gradient-to-r from-transparent via-blue-300/40 to-transparent" />
              <div aria-hidden="true" className="pointer-events-none absolute inset-y-8 left-1 w-1 rounded-full bg-gradient-to-b from-transparent via-blue-400/25 to-transparent" />
              <div aria-hidden="true" className="pointer-events-none absolute inset-y-8 right-1 w-1 rounded-full bg-gradient-to-b from-transparent via-cyan-300/20 to-transparent" />

              <div
                ref={readerSpreadRef}
                className={`relative grid h-[min(74vh,760px)] min-h-[500px] overflow-hidden rounded-[1.25rem] border ${readerThemeClasses.border} ${readerThemeClasses.spread} md:grid-cols-2`}
              >
                <div
                  key={`left-${pageIndex}`}
                  className={`relative hidden min-h-0 min-w-0 flex-col overflow-hidden px-8 py-9 md:flex lg:px-11 lg:py-11 ${
                    pageTurnDirection === "previous"
                      ? "reader-page-open-previous"
                      : pageTurnDirection === "next"
                        ? "reader-page-fade"
                        : ""
                  } ${readerThemeClasses.leftPage}`}
                >
                  {pageTurnDirection === "previous" && (
                    <span aria-hidden="true" className="reader-page-sheen reader-page-sheen-previous z-10" />
                  )}
                  <div className={`flex items-center justify-between gap-3 border-b pb-3 ${readerThemeClasses.divider}`}>
                    <p className={`text-[10px] font-bold uppercase tracking-[0.2em] ${readerThemeClasses.muted}`}>
                      {facingPage ? (facingChapterTitle || `Chapter ${Math.max(1, currentChapterNumber - 1)}`) : "ReadIt edition"}
                    </p>
                    <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${readerThemeClasses.dot}`} />
                  </div>

                  {facingPage ? (
                    <article className={`mt-6 min-h-0 flex-1 space-y-4 overflow-hidden leading-8 ${fontSizes[fontSize]} ${bodyFontClass} ${readerThemeClasses.article}`}>
                      {facingPageText
                        ? renderReaderParagraphs(facingPageText)
                        : <p>This page has no readable text.</p>}
                    </article>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center px-4 text-center">
                      <span className={`flex h-12 w-12 items-center justify-center rounded-2xl border ${readerThemeClasses.border} ${readerThemeClasses.accent}`}>
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
                          <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
                        </svg>
                      </span>
                      <p className={`mt-6 font-serif text-3xl font-bold leading-tight ${readerThemeClasses.title}`}>{work.title}</p>
                      {work.author_display && (
                        <p className={`mt-3 font-serif text-sm italic ${readerThemeClasses.subtitle}`}>{work.author_display}</p>
                      )}
                      <span aria-hidden="true" className={`mt-6 h-px w-16 ${readerThemeClasses.spineLine}`} />
                      <p className={`mt-4 text-[10px] font-bold uppercase tracking-[0.24em] ${readerThemeClasses.muted}`}>ReadIt edition</p>
                    </div>
                  )}

                  <div className={`mt-6 flex items-center justify-between border-t pt-3 text-[11px] font-medium ${readerThemeClasses.divider} ${readerThemeClasses.muted}`}>
                    <span>{facingPage ? "ReadIt" : ""}</span>
                    <span>{facingPage ? pageIndex : ""}</span>
                  </div>
                </div>

                <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 hidden w-10 -translate-x-1/2 md:block">
                  <div className={`absolute inset-y-0 left-0 w-5 bg-gradient-to-r ${readerThemeClasses.spineLeft}`} />
                  <div className={`absolute inset-y-0 right-0 w-5 bg-gradient-to-l ${readerThemeClasses.spineRight}`} />
                  <div className={`absolute inset-y-4 left-1/2 w-px -translate-x-1/2 ${readerThemeClasses.spineLine}`} />
                </div>

                <div
                  key={`right-${pageIndex}`}
                  className={`relative flex min-h-0 min-w-0 flex-col overflow-hidden px-6 py-8 sm:px-9 sm:py-10 lg:px-11 lg:py-11 ${
                    pageTurnDirection === "next"
                      ? "reader-page-open-next"
                      : pageTurnDirection === "previous"
                        ? "reader-page-fade"
                        : ""
                  } ${readerThemeClasses.rightPage}`}
                >
                  {pageTurnDirection === "next" && (
                    <span aria-hidden="true" className="reader-page-sheen reader-page-sheen-next z-10" />
                  )}
                  <div className={`flex items-start justify-between gap-3 border-b pb-3 ${readerThemeClasses.divider}`}>
                    <h1 className={`font-serif text-sm font-bold ${readerThemeClasses.heading}`}>
                      {chapterTitle || `Chapter ${currentChapterNumber}`}
                      {currentPage?.continuation && <span className={`ml-2 text-[10px] font-normal uppercase tracking-[0.14em] ${readerThemeClasses.muted}`}>continued</span>}
                    </h1>
                    <span className={`max-w-[45%] truncate text-right text-xs ${readerThemeClasses.muted}`}>{work.title}</span>
                  </div>

                  {speechPlayback !== "idle" && (
                    <p role="status" className={`mt-3 inline-flex items-center gap-2 text-xs ${readerThemeClasses.muted}`}>
                      <span aria-hidden="true" className={`h-1.5 w-1.5 animate-pulse rounded-full ${readerThemeClasses.dot}`} />
                      {speechPlayback === "playing" ? "Narration playing" : "Narration paused"} · {storyVoiceLabel}
                    </p>
                  )}

                  <article
                    className={`relative z-[1] mt-5 min-h-0 flex-1 space-y-4 overflow-hidden leading-8 ${fontSizes[fontSize]} ${bodyFontClass} ${readerThemeClasses.article}`}
                  >
                    {pageText
                      ? renderReaderParagraphs(pageText)
                      : <p>This page has no readable text.</p>}
                  </article>

                  <div className={`mt-6 flex items-center justify-between border-t pt-3 text-[11px] font-medium ${readerThemeClasses.divider} ${readerThemeClasses.muted}`}>
                    <span>{pageIndex + 1}</span>
                    <span className="hidden text-[10px] uppercase tracking-[0.2em] sm:inline">ReadIt</span>
                  </div>
                </div>

                {pageTurnDirection && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 z-20 rounded-[1.25rem] ${readerThemeClasses.veil} [animation:readit-page-veil_480ms_ease-out_forwards]`}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 px-2 pb-1 pt-3 sm:px-4">
                <button
                  type="button"
                  onClick={() => turnPage("previous")}
                  disabled={pageIndex === 0 || pageTurnDirection !== null}
                  className="inline-flex min-w-24 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.09] hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <span aria-hidden="true">←</span>
                  Previous
                </button>

                <div className="order-first w-full text-center sm:order-none sm:w-auto">
                  <p aria-live="polite" className="text-xs font-semibold text-slate-300">
                    Page {pageIndex + 1} of {displayPages.length}
                  </p>
                  <div className="mx-auto mt-1.5 h-1 w-40 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-500"
                      style={{ width: `${displayPages.length > 0 ? ((pageIndex + 1) / displayPages.length) * 100 : 0}%` }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => turnPage("next")}
                  disabled={pageIndex === displayPages.length - 1 || pageTurnDirection !== null}
                  className="inline-flex min-w-24 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.09] hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                >
                  Next
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </div>
          </section>

          <button
            type="button"
            onClick={() => turnPage("next")}
            disabled={pageIndex === displayPages.length - 1 || pageTurnDirection !== null}
            aria-label="Next page"
            className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-2xl text-slate-300 shadow-[0_14px_30px_-18px_rgba(0,0,0,0.9)] transition hover:bg-white/[0.09] hover:text-white disabled:cursor-not-allowed disabled:opacity-25 sm:flex"
          >
            ›
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-6 text-slate-100 sm:px-8 sm:py-8">
      <Link href="/search" className="text-sm font-medium text-blue-300 transition hover:text-blue-200 hover:underline">← Back to books</Link>

      <section className="mt-5 grid gap-8 rounded-2xl border border-white/10 bg-[#161d29]/75 p-5 text-slate-100 shadow-[0_18px_44px_-32px_rgba(0,0,0,0.8)] backdrop-blur sm:p-8 md:grid-cols-[minmax(240px,0.8fr)_1.2fr] md:gap-10">
        <div>
          <div className="relative mx-auto aspect-[2/3] w-full max-w-sm overflow-hidden rounded-xl bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 shadow-lg shadow-slate-950/40 ring-1 ring-white/10">
            {work.cover_url ? (
              <Image
                src={work.cover_url}
                alt={`Cover of ${work.title}`}
                fill
                unoptimized
                sizes="(max-width: 768px) 90vw, 360px"
                className="object-cover"
                priority
              />
            ) : (
              <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 p-6 text-white/90">
                <span className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-100/80">ReadIt</span>
                <div>
                  <p className="font-serif text-3xl font-bold leading-tight text-white/90">{work.title}</p>
                  {work.author_display && (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-blue-100/80">
                      <span>{work.author_display}</span>
                      {creatorProfile?.is_verified && <VerifiedBadge className="h-3.5 w-3.5" />}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
          {work.cover_attribution && (
            <p className="mt-2 text-center text-[11px] leading-4 text-slate-500">
              Cover: {work.cover_attribution}
            </p>
          )}
          <button
            type="button"
            onClick={toggleLike}
            disabled={ownWork}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 font-semibold text-slate-200 transition hover:border-rose-400/30 hover:bg-rose-500/10 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span aria-hidden="true" className={liked ? "text-rose-400" : "text-slate-400"}>{liked ? "♥" : "♡"}</span>
            {liked ? "Liked" : "Like this book"}
            <span className="text-sm font-normal text-slate-400">· {work.like_count} likes</span>
          </button>
        </div>

        <div className="flex flex-col">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {work.section && (
                <span className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-3 py-1 text-xs font-medium capitalize text-emerald-200">
                  {work.section === "novels" ? "Community" : work.section === "education" ? "Learning" : work.section}
                </span>
              )}
              {externalRecord && (
                <span className="inline-flex rounded-full border border-blue-400/20 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-200">
                  {externalSourceLabel} catalog record
                </span>
              )}
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-100 sm:text-4xl">{work.title}</h1>
            {work.author_display && (
              <p className="mt-2 flex flex-wrap items-center gap-2 text-base text-slate-400">
                <span>by</span>
                {creatorProfile?.username ? (
                  <Link
                    href={`/u/${encodeURIComponent(creatorProfile.username)}`}
                    className="inline-flex items-center gap-1.5 font-medium text-blue-300 transition hover:text-blue-200 hover:underline"
                  >
                    <span>{work.author_display}</span>
                    {creatorProfile.is_verified && <VerifiedBadge className="h-4 w-4" />}
                  </Link>
                ) : (
                  <span>{work.author_display}</span>
                )}
              </p>
            )}
            <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-rose-300">
              <span aria-hidden="true">♥</span>
              {work.like_count} {work.like_count === 1 ? "like" : "likes"}
            </p>
          </div>

          {externalRecord ? (
            <div className="mt-6 rounded-xl border border-blue-400/20 bg-blue-500/10 p-4 text-sm text-blue-200">
              <p className="font-semibold text-blue-100">Metadata-only catalog record</p>
              <p className="mt-1 leading-6 text-blue-200/80">
                This book was imported from {externalSourceLabel}. It does not include readable chapters
                in ReadIt; you can still save it to shelves, rate it, and open the source record for reference.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {work.external_url && (
                  <a
                    href={work.external_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-blue-400/30 bg-blue-500/15 px-3 py-2 text-xs font-semibold text-blue-100 transition hover:bg-blue-500/25"
                  >
                    View source record
                  </a>
                )}
                <Link
                  href="/search"
                  className="rounded-lg border border-blue-400/30 bg-blue-500/15 px-3 py-2 text-xs font-semibold text-blue-100 transition hover:bg-blue-500/25"
                >
                  Find another edition
                </Link>
              </div>
            </div>
          ) : pages.length > 0 ? (
            <Link
              href={`/works/${work.id}/read`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex min-h-12 items-center justify-center rounded-xl bg-blue-600 px-6 py-3 text-center font-semibold text-white shadow-[0_18px_40px_-20px_rgba(37,99,235,0.9)] transition hover:bg-blue-500"
            >
              Read book
            </Link>
          ) : null}

          <nav aria-label="Book details" className="mt-8 flex flex-wrap gap-5 border-b border-white/10 text-sm">
            <a href="#description" className="border-b-2 border-blue-500 pb-3 font-semibold text-blue-300">Description</a>
            {workAuthors.length > 0 && (
              <a href="#authors" className="pb-3 text-slate-400 transition hover:text-slate-100">Authors</a>
            )}
            <a href="#catalog-links" className="pb-3 text-slate-400 transition hover:text-slate-100">Editions &amp; links</a>
            <a href="#reviews" className="pb-3 text-slate-400 transition hover:text-slate-100">Reviews</a>
          </nav>

          <section id="description" className="pt-5">
            <h2 className="sr-only">Description</h2>
            <p className="whitespace-pre-wrap leading-relaxed text-slate-300">
              {work.description || "No description has been added for this book yet."}
            </p>
          </section>

          {externalRecord && work.subjects && work.subjects.length > 0 && (
            <div className="mt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Subjects</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {work.subjects.slice(0, 12).map((subject) => (
                  <span key={subject} className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-xs text-slate-300">
                    {subject}
                  </span>
                ))}
              </div>
            </div>
          )}

          {externalRecord ? (
            <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                <dt className="text-xs text-slate-400">Published</dt>
                <dd className="mt-1 font-semibold text-slate-100">{work.published_year ?? "—"}</dd>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                <dt className="text-xs text-slate-400">Publisher</dt>
                <dd className="mt-1 break-words font-semibold text-slate-100">{work.publisher || "—"}</dd>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                <dt className="text-xs text-slate-400">Pages</dt>
                <dd className="mt-1 font-semibold text-slate-100">{work.page_count ?? "—"}</dd>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                <dt className="text-xs text-slate-400">Language</dt>
                <dd className="mt-1 font-semibold text-slate-100">{work.language || "—"}</dd>
              </div>
              {(work.isbn_13 || work.isbn_10) && (
                <div className="col-span-2 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 sm:col-span-1">
                  <dt className="text-xs text-slate-400">ISBN</dt>
                  <dd className="mt-1 break-all font-semibold text-slate-100">{work.isbn_13 || work.isbn_10}</dd>
                </div>
              )}
            </dl>
          ) : (
            <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                <dt className="text-xs text-slate-400">Pages</dt>
                <dd className="mt-1 font-semibold text-slate-100">{pages.length || "—"}</dd>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                <dt className="text-xs text-slate-400">Chapters</dt>
                <dd className="mt-1 font-semibold text-slate-100">{chapters.length || "—"}</dd>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                <dt className="text-xs text-slate-400">Reading</dt>
                <dd className="mt-1 font-semibold text-slate-100">{work.tts_allowed ? "Text and audio" : "Text"}</dd>
              </div>
            </dl>
          )}

          {workAuthors.length > 0 && (
            <section id="authors" className="mt-6 scroll-mt-24 border-t border-white/10 pt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {workAuthors.length === 1 ? "Author" : "Authors"}
              </h3>
              <ul className="mt-3 space-y-4">
                {workAuthors.map((link) => {
                  const author = link.author;
                  const authorSource = author.external_source;
                  const authorExternalId = author.external_id;
                  const authorHref = (authorSource === "openlibrary" || authorSource === "googlebooks") && authorExternalId
                    ? `/authors/${authorSource}/${encodeURIComponent(authorExternalId)}`
                    : null;
                  const dates = [author.birth_date, author.death_date].filter(Boolean).join(" – ");
                  return (
                    <li key={`${author.id}-${link.role}`} className="flex gap-4 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                      <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 text-lg font-bold text-white ring-1 ring-white/10">
                        <span aria-hidden="true">{author.name.trim().charAt(0).toUpperCase() || "?"}</span>
                        {author.photo_url && (
                          <Image
                            src={author.photo_url}
                            alt={`Portrait of ${author.name}`}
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
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm">
                          {authorHref ? (
                            <Link href={authorHref} className="font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
                              {author.name}
                            </Link>
                          ) : (
                            <span className="font-semibold text-slate-100">{author.name}</span>
                          )}
                          {link.role && link.role !== "author" && (
                            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                              {link.role}
                            </span>
                          )}
                        </p>
                        {dates && <p className="mt-0.5 text-xs text-slate-500">{dates}</p>}
                        {author.bio && (
                          <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm leading-6 text-slate-300">{author.bio}</p>
                        )}
                        <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold">
                          {authorHref && (
                            <Link href={authorHref} className="text-blue-300 transition hover:text-blue-200 hover:underline">
                              View author profile
                            </Link>
                          )}
                          {author.website && isHttpUrl(author.website) && (
                            <a
                              href={author.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-300 transition hover:text-blue-200 hover:underline"
                            >
                              Website
                            </a>
                          )}
                          {author.wikidata_id && (
                            <a
                              href={`https://www.wikidata.org/wiki/${encodeURIComponent(author.wikidata_id)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-300 transition hover:text-blue-200 hover:underline"
                            >
                              Wikidata
                            </a>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </section>

      <section id="catalog-links" className="mt-8 scroll-mt-24 rounded-2xl border border-white/10 bg-[#161d29]/75 p-6 text-slate-100 shadow-[0_18px_44px_-32px_rgba(0,0,0,0.8)] backdrop-blur">
        <div>
          <h2 className="text-xl font-bold text-slate-100">Editions and trusted links</h2>
          <p className="mt-1 text-sm text-slate-400">ReadIt links to external providers; it does not host books from these destinations.</p>
        </div>

        <div className="mt-6">
          <h3 className="font-semibold text-slate-100">Available editions</h3>
          {editions.length === 0 ? (
            <p className="mt-2 text-sm text-slate-400">No additional editions have been added to this record yet.</p>
          ) : (
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {editions.map((edition) => {
                const details = [edition.publisher, edition.published_year, edition.format]
                  .filter(Boolean)
                  .join(" · ");
                const isbn = edition.isbn_13 || edition.isbn_10;
                return (
                  <li key={edition.id} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                    <div className="flex gap-3">
                      {edition.cover_url && (
                        <div className="relative h-24 w-16 shrink-0 overflow-hidden rounded-md bg-slate-900 ring-1 ring-white/10">
                          <Image
                            src={edition.cover_url}
                            alt={`Cover of ${edition.title}`}
                            fill
                            unoptimized
                            sizes="64px"
                            className="object-cover"
                          />
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="font-semibold text-slate-100">
                          {edition.title}
                          {edition.subtitle && <span className="font-normal text-slate-300">: {edition.subtitle}</span>}
                        </h4>
                        {details && <p className="mt-1 text-sm text-slate-400">{details}</p>}
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                          {isbn && <span>ISBN: {isbn}</span>}
                          {edition.page_count && <span>{edition.page_count} pages</span>}
                          {edition.language && <span>{edition.language}</span>}
                        </div>
                        {edition.cover_attribution && (
                          <p className="mt-2 text-[11px] leading-4 text-slate-500">Cover: {edition.cover_attribution}</p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mt-7 border-t border-white/10 pt-5">
          <h3 className="font-semibold text-slate-100">Read, find at a library, or buy</h3>
          {sortedBookLinks.length === 0 && !externalRecord ? (
            <p className="mt-2 text-sm text-slate-400">No curated reading, library, or purchase links are available yet.</p>
          ) : (
            <div className="mt-4 grid gap-5 sm:grid-cols-3">
              {bookLinkTypes.map((linkTypeOption) => {
                const links = sortedBookLinks.filter((link) => link.type === linkTypeOption.value);
                const showGeneratedRead = externalRecord && linkTypeOption.value === "read";
                const showUnavailable = externalRecord && linkTypeOption.value !== "read" && links.length === 0;
                if (links.length === 0 && !showGeneratedRead && !showUnavailable) return null;
                return (
                  <div key={linkTypeOption.value}>
                    <h4 className="text-sm font-semibold text-slate-300">{linkTypeOption.label}</h4>
                    <ul className="mt-2 space-y-2">
                      {links.map((link) => (
                        <li key={link.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-w-0 text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline"
                          >
                            <span className="block break-words">{link.label || link.provider}</span>
                            {link.label && <span className="mt-0.5 block text-xs font-normal text-slate-500">{link.provider}</span>}
                          </a>
                          {isModerator && (
                            <span className="flex shrink-0 gap-2">
                              <button type="button" onClick={() => editBookLink(link)} className="text-xs font-medium text-slate-300 hover:text-white">
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void removeBookLink(link)}
                                disabled={removingLinkId === link.id}
                                className="text-xs font-medium text-rose-300 hover:text-rose-200 disabled:opacity-50"
                              >
                                {removingLinkId === link.id ? "Removing..." : "Remove"}
                              </button>
                            </span>
                          )}
                        </li>
                      ))}
                      {showGeneratedRead && (
                        <li className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                          {externalReadUrl ? (
                            <a
                              href={externalReadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block min-w-0 text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline"
                            >
                              <span className="block break-words">Read on {externalSourceLabel}</span>
                              <span className="mt-0.5 block text-xs font-normal text-slate-500">
                                Opens the {externalSourceLabel} record in a new tab
                              </span>
                            </a>
                          ) : (
                            <>
                              <p className="text-sm font-medium text-slate-500">Not available</p>
                              <p className="mt-0.5 text-xs text-slate-500">No verified reading link is available for this record yet.</p>
                            </>
                          )}
                        </li>
                      )}
                      {showUnavailable && (
                        <li className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                          <p className="text-sm font-medium text-slate-500">Not available</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            No verified {linkTypeOption.label.toLowerCase()} link is available for this record yet.
                          </p>
                        </li>
                      )}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {isModerator && (
          <details className="mt-6 rounded-xl border border-blue-400/20 bg-blue-500/[0.06] p-4">
            <summary className="cursor-pointer font-semibold text-blue-200">
              {editingLinkId ? "Edit curated link" : "Moderator: manage curated links"}
            </summary>
            <form onSubmit={saveBookLink} className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-medium text-slate-200">
                Link type
                <select
                  value={linkType}
                  onChange={(event) => {
                    const selectedType = bookLinkTypes.find((option) => option.value === event.target.value);
                    if (selectedType) setLinkType(selectedType.value);
                  }}
                  className="rounded-xl border border-white/10 bg-[#101622] px-3.5 py-2.5 text-white focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                >
                  {bookLinkTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium text-slate-200">
                Provider
                <input
                  value={linkProvider}
                  onChange={(event) => setLinkProvider(event.target.value)}
                  maxLength={80}
                  required
                  className="rounded-xl border border-white/10 bg-[#101622] px-3.5 py-2.5 text-white placeholder:text-slate-500 focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                  placeholder="Library or provider name"
                />
              </label>
              <label className="grid gap-1.5 text-sm font-medium text-slate-200 sm:col-span-2">
                Destination URL
                <input
                  type="url"
                  value={linkUrl}
                  onChange={(event) => setLinkUrl(event.target.value)}
                  maxLength={1000}
                  required
                  className="rounded-xl border border-white/10 bg-[#101622] px-3.5 py-2.5 text-white placeholder:text-slate-500 focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                  placeholder="https://"
                />
              </label>
              <label className="grid gap-1.5 text-sm font-medium text-slate-200 sm:col-span-2">
                Display label (optional)
                <input
                  value={linkLabel}
                  onChange={(event) => setLinkLabel(event.target.value)}
                  maxLength={200}
                  className="rounded-xl border border-white/10 bg-[#101622] px-3.5 py-2.5 text-white placeholder:text-slate-500 focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
                  placeholder="For example, Read the publisher's preview"
                />
              </label>
              <div className="flex flex-wrap gap-3 sm:col-span-2">
                <button
                  type="submit"
                  disabled={savingLink}
                  className="rounded-xl bg-blue-600 px-5 py-2.5 font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savingLink ? "Saving..." : editingLinkId ? "Save link" : "Add link"}
                </button>
                {editingLinkId && (
                  <button type="button" onClick={resetBookLinkForm} className="rounded-xl border border-white/10 px-5 py-2.5 font-medium text-slate-300 transition hover:bg-white/[0.06]">
                    Cancel edit
                  </button>
                )}
              </div>
            </form>
          </details>
        )}
      </section>

      <section id="reviews" className="mt-8 scroll-mt-24 rounded-2xl border border-white/10 bg-[#161d29]/75 p-6 text-slate-100 shadow-[0_18px_44px_-32px_rgba(0,0,0,0.8)] backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-100">Reader feedback</h2>
            <p className="mt-1 text-sm text-slate-400">
              {Number(work.rating_avg).toFixed(1)} / 5 ({work.rating_count} ratings)
            </p>
          </div>
        </div>

        {ownWork ? (
          <p className="mt-5 text-sm text-slate-400">Authors cannot like or review their own work.</p>
        ) : userId ? (
          <div className="mt-6 grid gap-3 border-t border-white/10 pt-5">
            <label className="grid max-w-xs gap-1.5 text-sm font-semibold text-slate-200">
              Your rating
              <select value={rating} onChange={(event) => setRating(Number(event.target.value))}
                className="rounded-xl border border-white/10 bg-[#101622] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15">
                {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} star{value === 1 ? "" : "s"}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-slate-200">
              Review (optional)
              <textarea value={reviewBody} onChange={(event) => setReviewBody(event.target.value)} maxLength={5000} rows={4}
                className="rounded-xl border border-white/10 bg-[#101622] px-3.5 py-2.5 text-sm font-normal text-white placeholder:text-slate-500 focus:border-blue-400/70 focus:outline-none focus:ring-4 focus:ring-blue-500/15" placeholder="Share your thoughts about this book" />
              <span className="text-xs font-normal text-slate-500">{reviewBody.length}/5,000</span>
            </label>
            <div className="flex gap-3">
              <button onClick={saveReview} disabled={savingReview}
                className="rounded-xl bg-blue-600 px-5 py-2.5 font-semibold text-white shadow-[0_14px_30px_-16px_rgba(37,99,235,0.9)] transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">
                {savingReview ? "Saving..." : "Save rating"}
              </button>
              {reviews.some((review) => review.user_id === userId) && (
                <button onClick={deleteReview} className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-5 py-2.5 font-medium text-rose-200 transition hover:border-rose-400/40 hover:bg-rose-500/20">
                  Remove my review
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="mt-5 text-sm text-slate-400"><Link href="/login" className="font-medium text-blue-300 transition hover:text-blue-200 hover:underline">Log in</Link> to like or review this book.</p>
        )}

        <div className="mt-6 border-t border-white/10 pt-5">
          <h3 className="mb-4 text-lg font-bold text-slate-100">Reviews</h3>
          {reviews.length === 0 ? (
            <p className="text-slate-400">No reviews yet.</p>
          ) : (
            <ul className="space-y-4">
              {reviews.map((review) => (
                <li key={review.id} className="border-b border-white/[0.08] pb-4 last:border-0">
                  <div className="flex items-center justify-between gap-3">
                    {profiles[review.user_id]?.username ? (
                      <Link
                        href={`/u/${encodeURIComponent(profiles[review.user_id].username)}`}
                        className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-blue-300 transition hover:text-blue-200 hover:underline"
                      >
                        <span className="truncate">
                          {profiles[review.user_id]?.display_name || profiles[review.user_id]?.username}
                        </span>
                        {profiles[review.user_id]?.is_verified && <VerifiedBadge className="h-4 w-4" />}
                      </Link>
                    ) : (
                      <span className="font-semibold text-slate-100">Reader</span>
                    )}
                    <span aria-label={`${review.rating} out of 5 stars`} className="text-amber-300">{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span>
                  </div>
                  {review.body && <p className="mt-2 whitespace-pre-wrap text-slate-300">{review.body}</p>}
                  <time className="mt-2 block text-xs text-slate-500" dateTime={review.created_at}>
                    {new Date(review.created_at).toLocaleDateString()}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      <BookReportForm workId={work.id} workTitle={work.title} />
    </main>
  );
}

export default function WorkReaderPage() {
  return (
    <Suspense fallback={
      <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center gap-3 p-8 text-slate-100">
        <span aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-blue-400" />
        <p className="text-sm text-slate-300">Loading book...</p>
      </main>
    }>
      <WorkReaderContent />
    </Suspense>
  );
}
