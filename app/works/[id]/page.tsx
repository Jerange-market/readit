"use client";

import Link from "next/link";
import Image from "next/image";
import { useParams, usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Suspense } from "react";
import { demoBooks } from "../../demoBooks";
import BookReportForm from "../../components/BookReportForm";
import { supabase } from "../../supabase";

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
  demo?: boolean;
  cover_gradient?: string;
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
};

type SpeechPlayback = "idle" | "playing" | "paused";

const fontSizes = ["text-base", "text-lg", "text-xl", "text-2xl"];

function extractText(html: string) {
  const document = new DOMParser().parseFromString(html, "text/html");
  return document.body.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

function WorkReaderContent() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const workId = params.id;
  const readerMode = pathname.endsWith("/read");
  const [work, setWork] = useState<Work | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [pages, setPages] = useState<Page[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [fontSize, setFontSize] = useState(1);
  const [theme, setTheme] = useState<"light" | "sepia" | "dark">("light");
  const [userId, setUserId] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [liked, setLiked] = useState(false);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ReviewerProfile>>({});
  const [rating, setRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const [savingReview, setSavingReview] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [speechPlayback, setSpeechPlayback] = useState<SpeechPlayback>("idle");
  const progressSaveQueue = useRef(Promise.resolve());
  const speechUtterance = useRef<SpeechSynthesisUtterance | null>(null);
  const currentPage = pages[pageIndex];
  const pageText = useMemo(() => currentPage ? extractText(currentPage.content_html) : "", [currentPage]);
  const ownWork = Boolean(userId && work?.uploaded_by === userId);

  const refreshWorkAggregates = useCallback(async () => {
    const { data: refreshedWork, error: refreshError } = await supabase
      .from("works").select("rating_avg, rating_count, like_count")
      .eq("id", workId).maybeSingle();
    if (refreshError) {
      setError(refreshError.message);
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
      if (isActive()) setError(reviewError.message);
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
      .select("user_id, username, display_name")
      .in("user_id", userIds);
    if (profilesError) {
      if (isActive()) setError(profilesError.message);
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
      setError("");

      const demoBook = process.env.NODE_ENV === "development"
        ? demoBooks.find((book) => book.id === workId)
        : undefined;
      if (demoBook) {
        const demoChapterId = `${demoBook.id}-chapter`;
        setWork({ ...demoBook, uploaded_by: null });
        setChapters([{ id: demoChapterId, order_index: 1, title: "Preview" }]);
        setPages([
          {
            id: `${demoBook.id}-page-1`,
            chapter_id: demoChapterId,
            order_index: 1,
            content_html: `Welcome to the preview of ${demoBook.title}. ${demoBook.description}`,
          },
          {
            id: `${demoBook.id}-page-2`,
            chapter_id: demoChapterId,
            order_index: 2,
            content_html: "This sample page lets you try the reader layout, page controls, and text settings. This demonstration text is not part of a published book.",
          },
        ]);
        setUserId(null);
        setVerified(false);
        setLiked(false);
        setReviews([]);
        setProfiles({});
        setLoaded(true);
        return;
      }

      const { data: workData, error: workError } = await supabase
        .from("works")
        .select("*")
        .eq("id", workId)
        .maybeSingle();
      if (!active) return;
      if (workError) {
        setError(workError.message);
        setLoaded(true);
        return;
      }
      if (!workData) {
        setError("This book is unavailable.");
        setLoaded(true);
        return;
      }
      setWork(workData as Work);

      const { data: chapterRows, error: chaptersError } = await supabase
        .from("chapters")
        .select("id, order_index, title")
        .eq("work_id", workId)
        .order("order_index");
      if (!active) return;
      if (chaptersError) {
        setError(chaptersError.message);
        setLoaded(true);
        return;
      }
      const chapterList = (chapterRows ?? []) as Chapter[];
      setChapters(chapterList);

      if (chapterList.length === 0) {
        setError("This book does not have any chapters yet.");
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
        setError(pagesError.message);
        setLoaded(true);
        return;
      }
      const chapterOrder = new Map(chapterList.map((chapter, index) => [chapter.id, index]));
      const pageList = ((pageRows ?? []) as Page[]).sort((a, b) => {
        return (chapterOrder.get(a.chapter_id) ?? 0) - (chapterOrder.get(b.chapter_id) ?? 0)
          || a.order_index - b.order_index;
      });
      setPages(pageList);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        setError(authError.message);
      }
      const user = authData.user;
      setUserId(user?.id ?? null);
      setVerified(Boolean(user?.email_confirmed_at));

      if (user) {
        const [progressResult, likeResult] = await Promise.all([
          supabase.from("reading_progress").select("page_id")
            .eq("user_id", user.id).eq("work_id", workId).maybeSingle(),
          supabase.from("likes").select("id")
            .eq("user_id", user.id).eq("work_id", workId).maybeSingle(),
        ]);
        if (!active) return;
        if (progressResult.error || likeResult.error) {
          setError(progressResult.error?.message ?? likeResult.error?.message ?? "Could not load your reading state.");
        }
        const savedIndex = pageList.findIndex((page) => page.id === progressResult.data?.page_id);
        if (savedIndex >= 0) setPageIndex(savedIndex);
        setLiked(Boolean(likeResult.data));

        const { data: ownReview, error: ownReviewError } = await supabase
          .from("reviews")
          .select("rating, body")
          .eq("work_id", workId).eq("user_id", user.id).maybeSingle();
        if (!active) return;
        if (ownReviewError) setError(ownReviewError.message);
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
  }, [loadReviews, workId]);

  useEffect(() => {
    if (!readerMode || !loaded || !userId || !work || !currentPage || pages.length === 0) return;
    const chapter = chapters.find((item) => item.id === currentPage.chapter_id);
    if (!chapter) return;

    progressSaveQueue.current = progressSaveQueue.current.then(async () => {
      const { error: saveError } = await supabase.from("reading_progress").upsert({
        user_id: userId,
        work_id: work.id,
        chapter_id: chapter.id,
        page_id: currentPage.id,
        percent_complete: ((pageIndex + 1) / pages.length) * 100,
        last_read_at: new Date().toISOString(),
      }, { onConflict: "user_id,work_id" });
      if (saveError) setError(saveError.message);
    });
  }, [chapters, currentPage, loaded, pageIndex, pages.length, readerMode, userId, work]);

  useEffect(() => {
    if (!readerMode || !loaded || !userId || !work || pages.length === 0) return;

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
        if (active) setError(saveError.message);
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
  }, [loaded, pages.length, readerMode, userId, work]);

  const toggleLike = async () => {
    if (!userId || !verified) {
      setError("Verify your email and sign in before liking books.");
      return;
    }
    if (ownWork) {
      setError("You cannot like your own work.");
      return;
    }
    setError("");
    const result = liked
      ? await supabase.from("likes").delete().eq("user_id", userId).eq("work_id", workId)
      : await supabase.from("likes").insert({ user_id: userId, work_id: workId });
    if (result.error) {
      setError(result.error.message);
      return;
    }
    setLiked(!liked);
    setWork((current) => current
      ? { ...current, like_count: current.like_count + (liked ? -1 : 1) }
      : current);
  };

  const saveReview = async () => {
    if (!userId || !verified) {
      setError("Verify your email and sign in before rating or reviewing books.");
      return;
    }
    if (ownWork) {
      setError("You cannot rate or review your own work.");
      return;
    }
    if (reviewBody.length > 5000) {
      setError("Reviews must be 5,000 characters or fewer.");
      return;
    }
    setSavingReview(true);
    setError("");
    setNotice("");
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
      setError(saveError.message);
      return;
    }
    setNotice("Your rating and review were saved.");
    await loadReviews();
    await refreshWorkAggregates();
  };

  const saveSelectedQuote = async () => {
    if (!userId) {
      setError("Sign in to save quotes to your library.");
      return;
    }
    const quoteText = window.getSelection()?.toString().trim() ?? "";
    if (!quoteText) {
      setError("Select a passage on the page before saving a quote.");
      return;
    }
    if (quoteText.length > 2000) {
      setError("Quotes must be 2,000 characters or fewer.");
      return;
    }
    setError("");
    const { error: quoteError } = await supabase.from("saved_quotes").insert({
      user_id: userId,
      work_id: workId,
      quote_text: quoteText,
    });
    if (quoteError) {
      setError(quoteError.message);
      return;
    }
    setNotice("Quote saved to My Library.");
  };

  const deleteReview = async () => {
    if (!userId) return;
    const { error: deleteError } = await supabase.from("reviews")
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("work_id", workId).eq("user_id", userId);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setReviewBody("");
    setNotice("Your review was removed.");
    await loadReviews();
    await refreshWorkAggregates();
  };

  const toggleSpeech = () => {
    if (!("speechSynthesis" in window)) {
      setError("Text-to-speech is not supported in this browser.");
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
      setError("There is no text on this page to read aloud.");
      return;
    }

    const utterance = new SpeechSynthesisUtterance(pageText);
    const voices = window.speechSynthesis.getVoices();
    const englishVoices = voices.filter((voice) => voice.lang.toLowerCase().startsWith("en"));
    const storytellingVoice = englishVoices.find((voice) =>
      /natural|aria|jenny|samantha|serena|zira|salli|joanna|daniel|google uk english/i.test(voice.name));
    utterance.voice = storytellingVoice ?? englishVoices[0] ?? null;
    utterance.rate = 0.88;
    utterance.pitch = 0.94;
    utterance.volume = 1;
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
        setError("Text-to-speech could not read this page.");
      }
    };
    speechUtterance.current = utterance;
    window.speechSynthesis.speak(utterance);
    setError("");
  };

  const stopSpeech = () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    speechUtterance.current = null;
    setSpeechPlayback("idle");
  };

  useEffect(() => {
    return () => {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      speechUtterance.current = null;
    };
  }, []);

  const chapterTitle = chapters.find((chapter) => chapter.id === currentPage?.chapter_id)?.title;
  const readerTheme = theme === "dark"
    ? "bg-gray-900 text-gray-100"
    : theme === "sepia"
      ? "bg-amber-50 text-amber-950"
      : "bg-white text-gray-900";
  const readerCanvas = theme === "dark"
    ? "bg-gray-950"
    : theme === "sepia"
      ? "bg-amber-100"
      : "bg-slate-100";
  const readerToolbar = theme === "dark"
    ? "border-gray-800 bg-gray-950 text-gray-100"
    : "border-stone-200 bg-white text-slate-800";

  if (!loaded) {
    return <main className="mx-auto min-h-screen max-w-4xl p-8">Loading book...</main>;
  }

  if (!work) {
    return <main className="mx-auto min-h-screen max-w-4xl p-8"><p role="alert" className="text-red-600">{error}</p></main>;
  }

  if (readerMode) {
    if (!currentPage) {
      return (
        <main className={`min-h-screen p-6 ${readerCanvas}`}>
          <Link href={`/works/${work.id}`} className="font-medium text-blue-700 hover:underline">← Back to book</Link>
          <p role="alert" className="mx-auto mt-12 max-w-xl rounded-xl bg-white p-6 text-center text-slate-700">
            {error || "This book does not have any readable pages yet."}
          </p>
        </main>
      );
    }

    return (
      <main className={`min-h-screen ${readerCanvas}`}>
        <header className={`sticky top-0 z-10 border-b ${readerToolbar} shadow-sm`}>
          <div className="mx-auto grid max-w-screen-2xl grid-cols-[auto_1fr_auto] items-center gap-3 px-3 py-3 sm:px-6">
            <Link href={`/works/${work.id}`} className="whitespace-nowrap text-sm font-semibold text-blue-700 hover:underline">
              ← Book details
            </Link>
            <div className="min-w-0 text-center">
              <p className="truncate text-sm font-semibold">{chapterTitle || `Chapter ${chapters.findIndex((chapter) => chapter.id === currentPage.chapter_id) + 1}`}</p>
              <p className="truncate text-xs opacity-70">{work.title} · Page {pageIndex + 1} of {pages.length}</p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button type="button" onClick={() => setFontSize((size) => Math.max(0, size - 1))} disabled={fontSize === 0}
                aria-label="Decrease font size" className="rounded border border-current/30 px-2 py-1 disabled:opacity-40">A−</button>
              <button type="button" onClick={() => setFontSize((size) => Math.min(fontSizes.length - 1, size + 1))} disabled={fontSize === fontSizes.length - 1}
                aria-label="Increase font size" className="rounded border border-current/30 px-2 py-1 disabled:opacity-40">A+</button>
              <select aria-label="Reader theme" value={theme} onChange={(event) => setTheme(event.target.value as typeof theme)}
                className="rounded border border-current/30 bg-transparent px-2 py-1">
                <option value="light">Light</option>
                <option value="sepia">Sepia</option>
                <option value="dark">Dark</option>
              </select>
              <button type="button" onClick={() => void saveSelectedQuote()}
                title="Select text on the page, then save it to My Library"
                className="rounded-lg border border-current/20 px-3 py-2 text-sm font-semibold hover:bg-black/5">
                Save quote
              </button>
              {work.tts_allowed && (
                <button
                  type="button"
                  onClick={toggleSpeech}
                  aria-label={speechPlayback === "playing" ? "Pause narration" : speechPlayback === "paused" ? "Resume narration" : "Play narration"}
                  aria-pressed={speechPlayback === "playing"}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white hover:bg-blue-800"
                >
                  {speechPlayback === "playing" ? "Pause" : speechPlayback === "paused" ? "Resume" : "Play"}
                </button>
              )}
            </div>
          </div>
        </header>

        {error && <p role="alert" className="mx-auto mt-4 max-w-5xl px-4 text-red-700">{error}</p>}
        {notice && <p role="status" className="mx-auto mt-4 max-w-5xl px-4 text-emerald-700">{notice}</p>}

        <div className="mx-auto flex min-h-[calc(100vh-4.5rem)] max-w-screen-2xl items-stretch gap-2 px-2 py-4 sm:gap-4 sm:px-6 sm:py-6">
          <button
            type="button"
            onClick={() => { stopSpeech(); setPageIndex((index) => Math.max(0, index - 1)); }}
            disabled={pageIndex === 0}
            aria-label="Previous page"
            className="self-center rounded-full p-2 text-3xl text-slate-600 transition hover:bg-black/5 disabled:opacity-25 sm:p-3"
          >
            ‹
          </button>

          <section aria-label={`Reading ${work.title}`} className={`flex min-h-[78vh] min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200/70 shadow-xl ${readerTheme}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-current/10 px-6 py-4 sm:px-10">
              <h1 className="font-serif text-lg font-semibold">{chapterTitle || `Chapter ${chapters.findIndex((chapter) => chapter.id === currentPage.chapter_id) + 1}`}</h1>
              <span className="text-xs opacity-60">ReadIt · {work.title}</span>
            </div>

            {speechPlayback !== "idle" && (
              <p role="status" className="px-8 pt-4 text-sm opacity-70">
                {speechPlayback === "playing" ? "Narration playing" : "Narration paused"}
              </p>
            )}

            <article
              className={`mx-auto min-h-[62vh] w-full flex-1 px-7 py-8 leading-8 sm:px-12 sm:py-10 md:columns-2 md:gap-16 lg:px-16 ${fontSizes[fontSize]}`}
              style={{ columnRule: "1px solid rgba(148, 163, 184, 0.3)" }}
            >
              {pageText || "This page has no readable text."}
            </article>

            <div className="flex items-center justify-between border-t border-current/10 px-6 py-4 sm:px-10">
              <button type="button" onClick={() => { stopSpeech(); setPageIndex((index) => Math.max(0, index - 1)); }}
                disabled={pageIndex === 0} className="rounded-lg border border-current/20 px-4 py-2 text-sm disabled:opacity-35">
                Previous
              </button>
              <span className="text-xs opacity-60">Page {pageIndex + 1} of {pages.length}</span>
              <button type="button" onClick={() => { stopSpeech(); setPageIndex((index) => Math.min(pages.length - 1, index + 1)); }}
                disabled={pageIndex === pages.length - 1} className="rounded-lg border border-current/20 px-4 py-2 text-sm disabled:opacity-35">
                Next
              </button>
            </div>
          </section>

          <button
            type="button"
            onClick={() => { stopSpeech(); setPageIndex((index) => Math.min(pages.length - 1, index + 1)); }}
            disabled={pageIndex === pages.length - 1}
            aria-label="Next page"
            className="self-center rounded-full p-2 text-3xl text-slate-600 transition hover:bg-black/5 disabled:opacity-25 sm:p-3"
          >
            ›
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl bg-[#f7f4ee] px-4 py-6 sm:px-8 sm:py-8">
      <Link href="/search" className="text-sm font-medium text-blue-700 hover:underline">← Back to books</Link>

      {error && <p role="alert" className="mb-4 text-red-600">{error}</p>}
      {notice && <p role="status" className="mb-4 text-green-700">{notice}</p>}

      <section className="mt-5 grid gap-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-8 md:grid-cols-[minmax(240px,0.8fr)_1.2fr] md:gap-10">
        <div>
          <div
            className="relative mx-auto aspect-[2/3] w-full max-w-sm overflow-hidden rounded-xl bg-gradient-to-br from-amber-100 via-orange-200 to-slate-400 shadow-md"
            style={work.cover_gradient ? { backgroundImage: work.cover_gradient } : undefined}
          >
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
              <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-br from-amber-100 via-orange-200 to-slate-500 p-6 text-slate-900">
                <span className="text-xs font-semibold uppercase tracking-[0.2em]">ReadIt</span>
                <div>
                  <p className="font-serif text-3xl font-bold leading-tight">{work.title}</p>
                  {work.author_display && <p className="mt-3 text-sm font-medium">{work.author_display}</p>}
                </div>
              </div>
            )}
          </div>
          {work.demo ? (
            <p className="mt-4 rounded-xl border border-stone-200 bg-white px-4 py-3 text-center text-sm font-medium text-slate-600">
              Sample book · {work.like_count} sample likes
            </p>
          ) : (
            <button
              type="button"
              onClick={toggleLike}
              disabled={ownWork}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3 font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span aria-hidden="true" className={liked ? "text-rose-600" : ""}>{liked ? "♥" : "♡"}</span>
              {liked ? "Liked" : "Like this book"}
              <span className="text-sm font-normal text-slate-500">· {work.like_count} likes</span>
            </button>
          )}
        </div>

        <div className="flex flex-col">
          <div>
            {work.section && (
              <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium capitalize text-emerald-800">
                {work.section}
              </span>
            )}
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{work.title}</h1>
            {work.author_display && <p className="mt-2 text-base text-slate-600">by {work.author_display}</p>}
            {work.demo && <p className="mt-3 text-xs font-medium text-amber-800">Development sample preview</p>}
            <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-rose-700">
              <span aria-hidden="true">♥</span>
              {work.like_count} {work.like_count === 1 ? "like" : "likes"}{work.demo ? " (sample)" : ""}
            </p>
          </div>

          {pages.length > 0 ? (
            <Link
              href={`/works/${work.id}/read`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex min-h-12 items-center justify-center rounded-xl bg-orange-600 px-6 py-3 text-center font-semibold text-white shadow-sm transition hover:bg-orange-700"
            >
              Read book
            </Link>
          ) : (
            <p className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">The reader is not available for this book yet.</p>
          )}

          <nav aria-label="Book details" className="mt-8 flex flex-wrap gap-5 border-b border-stone-200 text-sm">
            <a href="#description" className="border-b-2 border-orange-600 pb-3 font-semibold text-orange-700">Description</a>
            <a href="#reviews" className="pb-3 text-slate-600 hover:text-slate-900">Reviews</a>
          </nav>

          <section id="description" className="pt-5">
            <h2 className="sr-only">Description</h2>
            <p className="whitespace-pre-wrap leading-relaxed text-slate-700">
              {work.description || "No description has been added for this book yet."}
            </p>
          </section>

          <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-[#f8f7f4] p-4">
              <dt className="text-xs text-slate-500">Pages</dt>
              <dd className="mt-1 font-semibold text-slate-900">{pages.length || "—"}</dd>
            </div>
            <div className="rounded-xl bg-[#f8f7f4] p-4">
              <dt className="text-xs text-slate-500">Chapters</dt>
              <dd className="mt-1 font-semibold text-slate-900">{chapters.length || "—"}</dd>
            </div>
            <div className="rounded-xl bg-[#f8f7f4] p-4">
              <dt className="text-xs text-slate-500">Reading</dt>
              <dd className="mt-1 font-semibold text-slate-900">{work.tts_allowed ? "Text and audio" : "Text"}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section id="reviews" className="mt-8 scroll-mt-24 rounded-2xl border bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold">Reader feedback</h2>
            <p className="mt-1 text-sm text-gray-600">
              {Number(work.rating_avg).toFixed(1)} / 5 ({work.rating_count} ratings)
            </p>
          </div>
        </div>

        {work.demo ? (
          <p className="mt-5 text-sm text-slate-600">This sample is for preview only. Likes, ratings, and reviews are not saved.</p>
        ) : ownWork ? (
          <p className="mt-5 text-sm text-gray-600">Authors cannot like or review their own work.</p>
        ) : userId ? (
          <div className="mt-6 grid gap-3 border-t pt-5">
            {!verified && <p className="text-sm text-amber-700">Verify your email before rating or reviewing.</p>}
            <label className="grid max-w-xs gap-1 text-sm font-medium">
              Your rating
              <select value={rating} onChange={(event) => setRating(Number(event.target.value))}
                className="rounded-lg border p-2">
                {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} star{value === 1 ? "" : "s"}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Review (optional)
              <textarea value={reviewBody} onChange={(event) => setReviewBody(event.target.value)} maxLength={5000} rows={4}
                className="rounded-lg border p-3 font-normal" placeholder="Share your thoughts about this book" />
              <span className="font-normal text-gray-500">{reviewBody.length}/5,000</span>
            </label>
            <div className="flex gap-3">
              <button onClick={saveReview} disabled={savingReview || !verified}
                className="rounded-lg bg-blue-600 px-5 py-2 font-semibold text-white disabled:opacity-50">
                {savingReview ? "Saving..." : "Save rating"}
              </button>
              {reviews.some((review) => review.user_id === userId) && (
                <button onClick={deleteReview} className="rounded-lg border px-5 py-2 hover:bg-gray-50">
                  Remove my review
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="mt-5 text-sm text-gray-600"><Link href="/login" className="text-blue-700 hover:underline">Log in</Link> to like or review this book.</p>
        )}

        <div className="mt-6 border-t pt-5">
          <h3 className="mb-4 text-lg font-bold">Reviews</h3>
          {reviews.length === 0 ? (
            <p className="text-gray-500">No reviews yet.</p>
          ) : (
            <ul className="space-y-4">
              {reviews.map((review) => (
                <li key={review.id} className="border-b pb-4 last:border-0">
                  <div className="flex items-center justify-between gap-3">
                    {profiles[review.user_id]?.username ? (
                      <Link href={`/u/${profiles[review.user_id].username}`} className="font-semibold text-blue-700 hover:underline">
                        {profiles[review.user_id]?.display_name || profiles[review.user_id]?.username}
                      </Link>
                    ) : (
                      <span className="font-semibold">Reader</span>
                    )}
                    <span aria-label={`${review.rating} out of 5 stars`} className="text-amber-600">{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span>
                  </div>
                  {review.body && <p className="mt-2 whitespace-pre-wrap text-gray-700">{review.body}</p>}
                  <time className="mt-2 block text-xs text-gray-500" dateTime={review.created_at}>
                    {new Date(review.created_at).toLocaleDateString()}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      {!work.demo && <BookReportForm workId={work.id} workTitle={work.title} />}
    </main>
  );
}

export default function WorkReaderPage() {
  return (
    <Suspense fallback={<main className="mx-auto min-h-screen max-w-4xl p-8">Loading book...</main>}>
      <WorkReaderContent />
    </Suspense>
  );
}
