"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../supabase";
import ConfirmDialog from "./ConfirmDialog";
import { bookTextSafetyError } from "../lib/bookSafety";
import { LEGAL_LINKS } from "../lib/legalLinks";
import {
  PUBLISHING_GENRES,
  UPLOAD_AGREEMENT_VERSION,
  isPublishingGenre,
} from "../lib/publishing";
import {
  buildStudioManuscript,
  countStudioWords,
  getStudioStats,
  studioFileName,
  type StudioChapter,
} from "../lib/studioManuscript";
import { showErrorToast, showToast } from "../lib/toast";
import {
  MAXIMUM_BOOK_FILE_BYTES,
  MAXIMUM_BOOK_FILE_SIZE_LABEL,
  MAXIMUM_EXTRACTED_TEXT_BYTES,
} from "../lib/uploadLimits";

const STUDIO_DRAFT_KEY = "readit-writing-studio-draft-v1";

type SubmitStage = "idle" | "preparing" | "uploading" | "saving" | "checking";
type SaveState = "idle" | "saving" | "saved" | "error";

function newChapterId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `chapter-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function initialChapter(): StudioChapter {
  return { id: "chapter-1", title: "", content: "" };
}

function blankChapter(): StudioChapter {
  return { id: newChapterId(), title: "", content: "" };
}

function submitStageLabel(stage: SubmitStage) {
  switch (stage) {
    case "preparing":
      return "Preparing manuscript...";
    case "uploading":
      return "Uploading manuscript...";
    case "saving":
      return "Saving private draft...";
    case "checking":
      return "Checking your book...";
    default:
      return "Submit to final review";
  }
}

function showStudioError(message: string, fallback = "Could not complete this action. Please try again.") {
  showErrorToast(message, fallback);
}

export default function WritingStudio() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [canUpload, setCanUpload] = useState(false);
  const [uploadBlockedReason, setUploadBlockedReason] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [draftHydrated, setDraftHydrated] = useState(false);

  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [author, setAuthor] = useState("");
  const [description, setDescription] = useState("");
  const [genre, setGenre] = useState("novels");
  const [language, setLanguage] = useState("en");
  const [rightsHolder, setRightsHolder] = useState("");
  const [chapters, setChapters] = useState<StudioChapter[]>(() => [initialChapter()]);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverInputKey, setCoverInputKey] = useState(0);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(false);

  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitStage, setSubmitStage] = useState<SubmitStage>("idle");
  const [resetOpen, setResetOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const loadUser = async () => {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;
      if (sessionError) {
        showStudioError(sessionError.message, "Could not check your sign-in state.");
        setLoading(false);
        return;
      }
      if (!sessionData.session) {
        setLoading(false);
        return;
      }
      const { data, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !data.user) {
        showStudioError(authError?.message ?? "", "Could not check your sign-in state.");
        setLoading(false);
        return;
      }
      setUserId(data.user.id);
      const { data: canCreateUpload, error: eligibilityError } = await supabase.rpc(
        "is_confirmed_active_readit_user",
      );
      if (!active) return;
      if (eligibilityError) {
        console.error("Could not check Writing Studio eligibility:", eligibilityError.message);
        setCanUpload(false);
        setUploadBlockedReason("Writing Studio is temporarily unavailable. Please try again later.");
      } else if (!canCreateUpload) {
        setCanUpload(false);
        setUploadBlockedReason("Your account must be active and your email address confirmed before you can submit a book.");
      } else {
        setCanUpload(true);
        setUploadBlockedReason(null);
      }
      setLoading(false);
    };
    void loadUser();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem(STUDIO_DRAFT_KEY);
        if (raw) {
          const stored = JSON.parse(raw) as Record<string, unknown>;
          if (typeof stored.title === "string") setTitle(stored.title);
          if (typeof stored.subtitle === "string") setSubtitle(stored.subtitle);
          if (typeof stored.author === "string") setAuthor(stored.author);
          if (typeof stored.description === "string") setDescription(stored.description);
          if (typeof stored.genre === "string" && isPublishingGenre(stored.genre)) setGenre(stored.genre);
          if (typeof stored.language === "string") setLanguage(stored.language);
          if (typeof stored.rightsHolder === "string") setRightsHolder(stored.rightsHolder);
          const storedChapters = Array.isArray(stored.chapters)
            ? stored.chapters
              .filter((chapter): chapter is Record<string, unknown> => Boolean(chapter) && typeof chapter === "object")
              .map((chapter) => ({
                id: typeof chapter.id === "string" && chapter.id ? chapter.id : newChapterId(),
                title: typeof chapter.title === "string" ? chapter.title : "",
                content: typeof chapter.content === "string" ? chapter.content : "",
              }))
            : [];
          if (storedChapters.length > 0) setChapters(storedChapters);
          if (typeof stored.savedAt === "string") {
            const parsedDate = new Date(stored.savedAt);
            if (!Number.isNaN(parsedDate.getTime())) setSavedAt(parsedDate);
          }
          setSaveState("saved");
        }
      } catch (error) {
        console.error("Could not load the local Writing Studio draft:", error);
      }
      if (active) setDraftHydrated(true);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!draftHydrated) return;
    const timer = window.setTimeout(() => {
      setSaveState("saving");
      try {
        const now = new Date();
        window.localStorage.setItem(
          STUDIO_DRAFT_KEY,
          JSON.stringify({
            title,
            subtitle,
            author,
            description,
            genre,
            language,
            rightsHolder,
            chapters,
            savedAt: now.toISOString(),
          }),
        );
        setSavedAt(now);
        setSaveState("saved");
      } catch (error) {
        console.error("Could not autosave the local Writing Studio draft:", error);
        setSaveState("error");
      }
    }, 550);
    return () => window.clearTimeout(timer);
  }, [
    draftHydrated,
    title,
    subtitle,
    author,
    description,
    genre,
    language,
    rightsHolder,
    chapters,
  ]);

  const manuscript = useMemo(() => buildStudioManuscript(chapters), [chapters]);
  const stats = useMemo(() => getStudioStats(chapters), [chapters]);
  const manuscriptBytes = useMemo(() => new TextEncoder().encode(manuscript), [manuscript]);
  const manuscriptSizeLabel = manuscriptBytes.length < 1024
    ? `${manuscriptBytes.length} B`
    : `${(manuscriptBytes.length / 1024).toFixed(1)} KB`;

  const updateChapter = (chapterId: string, updates: Partial<Pick<StudioChapter, "title" | "content">>) => {
    setChapters((current) => current.map((chapter) => (
      chapter.id === chapterId ? { ...chapter, ...updates } : chapter
    )));
  };

  const addChapter = () => {
    setChapters((current) => [...current, blankChapter()]);
  };

  const removeChapter = (chapterId: string) => {
    setChapters((current) => (current.length <= 1 ? current : current.filter((chapter) => chapter.id !== chapterId)));
  };

  const moveChapter = (index: number, direction: -1 | 1) => {
    setChapters((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const downloadManuscript = () => {
    if (!manuscript.trim()) {
      showToast("Write something before downloading your manuscript.", { tone: "info" });
      return;
    }
    const blob = new Blob([manuscript], { type: "text/plain;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = studioFileName(title);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    showToast("Manuscript downloaded as a .txt file.");
  };

  const resetLocalDraft = () => {
    setTitle("");
    setSubtitle("");
    setAuthor("");
    setDescription("");
    setGenre("novels");
    setLanguage("en");
    setRightsHolder("");
    setChapters([initialChapter()]);
    setCoverFile(null);
    setCoverInputKey((value) => value + 1);
    setRightsConfirmed(false);
    setAgreementAccepted(false);
    setSavedAt(null);
    setSaveState("idle");
    setResetOpen(false);
    try {
      window.localStorage.removeItem(STUDIO_DRAFT_KEY);
    } catch (error) {
      console.error("Could not clear the local Writing Studio draft:", error);
    }
    showToast("Started a fresh local draft.");
  };

  const submitBook = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    if (!userId || !canUpload) {
      showStudioError("Sign in with an active account to submit a book.");
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showStudioError("Add a book title before submitting your book.");
      return;
    }
    const cleanAuthor = author.trim();
    const cleanRightsHolder = rightsHolder.trim() || cleanAuthor;
    if (!cleanRightsHolder) {
      showStudioError("Enter an author name or rights holder.");
      return;
    }
    const manuscriptText = buildStudioManuscript(chapters);
    if (!manuscriptText) {
      showStudioError("Write at least one chapter before submitting your book.");
      return;
    }
    if (manuscriptText.length > MAXIMUM_EXTRACTED_TEXT_BYTES) {
      showStudioError("Text Studio books can contain up to 1 MB of text. Shorten the manuscript or split it into separate books.");
      return;
    }
    const safetyError = bookTextSafetyError(manuscriptText);
    if (safetyError) {
      showStudioError(safetyError);
      return;
    }
    if (coverFile && (
      !["image/jpeg", "image/png", "image/webp"].includes(coverFile.type)
      || coverFile.size === 0
      || coverFile.size > 3 * 1024 * 1024
    )) {
      showStudioError("The cover must be a JPG, PNG, or WebP image up to 3 MB.");
      return;
    }
    if (!rightsConfirmed || !agreementAccepted) {
      showStudioError("Confirm that you own the rights and accept the Content Policy.");
      return;
    }
    if (!crypto.subtle) {
      showStudioError("This browser cannot securely verify the manuscript. Please update your browser and try again.");
      return;
    }

    const manuscriptBytesForUpload = new TextEncoder().encode(manuscriptText);
    if (manuscriptBytesForUpload.length > MAXIMUM_BOOK_FILE_BYTES) {
      showStudioError(`The manuscript must be smaller than ${MAXIMUM_BOOK_FILE_SIZE_LABEL}.`);
      return;
    }

    setSubmitting(true);
    setSubmitStage("preparing");
    let uploadPath: string | null = null;
    let coverPath: string | null = null;
    try {
      const manuscriptBlob = new Blob([manuscriptText], { type: "text/plain" });
      let fileSha256: string;
      try {
        const digest = await crypto.subtle.digest("SHA-256", await manuscriptBlob.arrayBuffer());
        fileSha256 = Array.from(
          new Uint8Array(digest),
          (byte) => byte.toString(16).padStart(2, "0"),
        ).join("");
      } catch {
        throw new Error("Could not verify the manuscript. Please try again.");
      }

      uploadPath = `${userId}/${crypto.randomUUID()}.txt`;
      setSubmitStage("uploading");
      const { error: storageError } = await supabase.storage
        .from("book-uploads")
        .upload(uploadPath, manuscriptBlob, { contentType: "text/plain", upsert: false });
      if (storageError) throw new Error(storageError.message || "Could not upload the manuscript.");

      if (coverFile) {
        const extensionByType: Record<string, string> = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp",
        };
        coverPath = `${userId}/${crypto.randomUUID()}.${extensionByType[coverFile.type] ?? "jpg"}`;
        const { error: coverStorageError } = await supabase.storage
          .from("book-covers-pending")
          .upload(coverPath, coverFile, { contentType: coverFile.type, upsert: false });
        if (coverStorageError) {
          throw new Error(coverStorageError.message || "Could not upload the cover.");
        }
      }

      setSubmitStage("saving");
      const fileName = studioFileName(cleanTitle);
      const { data: upload, error: insertError } = await supabase
        .from("uploads")
        .insert({
          user_id: userId,
          title: cleanTitle,
          subtitle: subtitle.trim() || null,
          author_display: cleanAuthor || null,
          description: description.trim() || null,
          rights_holder: cleanRightsHolder,
          file_path: uploadPath,
          cover_path: coverPath,
          cover_mime_type: coverPath ? coverFile?.type ?? null : null,
          genre: isPublishingGenre(genre) ? genre : "novels",
          language: language.trim().slice(0, 20) || "en",
          file_format: "txt",
          file_sha256: fileSha256,
          original_file_name: fileName,
          mime_type: "text/plain",
          file_size_bytes: manuscriptBytesForUpload.length,
          status: "draft",
          scan_status: "pending",
          rights_confirmed: true,
          agreement_version: UPLOAD_AGREEMENT_VERSION,
        })
        .select("id")
        .single();
      if (insertError || !upload) {
        throw new Error(insertError?.message || "Could not save this book draft.");
      }
      const insertedUploadId = String(upload.id);
      uploadPath = null;
      coverPath = null;

      setSubmitStage("checking");
      let validationError: string | null = null;
      let validationReady = false;
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !sessionData.session) throw new Error("Your session expired. Sign in again.");
        const response = await fetch(`/api/uploads/${insertedUploadId}/validate`, {
          method: "POST",
          headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
        });
        const result = await response.json().catch(() => ({})) as {
          error?: string;
          status?: string;
          reason?: string | null;
        };
        if (response.ok) {
          validationReady = result.status === "ready";
        } else if (response.status !== 202) {
          validationError = result.error || "Your book was saved as a private draft, but validation could not finish. You can retry it from the final review page.";
        }
      } catch (error) {
        console.error("Writing Studio validation request failed:", error);
        validationError = error instanceof Error
          ? error.message
          : "Your book was saved as a private draft. Retry validation from the final review page.";
      }

      if (validationError) {
        showStudioError(validationError, "Your book was saved as a private draft. Retry validation from the final review page.");
      } else if (validationReady) {
        showToast("Manuscript validated. Opening the final review...");
      } else {
        showToast("Manuscript uploaded. Opening the final review...");
      }
      router.push(`/uploads/${insertedUploadId}/review`);
    } catch (error) {
      if (uploadPath) {
        const { error: cleanupError } = await supabase.storage.from("book-uploads").remove([uploadPath]);
        if (cleanupError) console.error("Studio manuscript cleanup failed:", cleanupError.message);
      }
      if (coverPath) {
        const { error: cleanupError } = await supabase.storage.from("book-covers-pending").remove([coverPath]);
        if (cleanupError) console.error("Studio cover cleanup failed:", cleanupError.message);
      }
      showStudioError(error instanceof Error ? error.message : "", "Could not submit this book. Please try again.");
    } finally {
      setSubmitting(false);
      setSubmitStage("idle");
    }
  };

  if (loading) {
    return (
      <main className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-slate-100 sm:px-8">
        <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 text-slate-300 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)]">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-orange-400/30 border-t-orange-400" aria-hidden="true" />
          Loading Writing Studio...
        </div>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl px-4 py-12 text-slate-100 sm:px-8">
        <div className="overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#171b3a]/95 via-[#0b1b32]/95 to-[#091729]/90 p-8 shadow-[0_32px_80px_-38px_rgba(0,0,0,0.9)]">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-400/20 bg-orange-500/10 text-orange-300">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
            </svg>
          </span>
          <p className="mt-5 inline-flex rounded-full border border-orange-400/20 bg-orange-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-orange-200">
            Writing Studio
          </p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-white">Write and publish in ReadIt</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">
            Draft your book chapter by chapter, autosave it in this browser, then send it through ReadIt&apos;s validation and final review.
            Log in to start writing.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/login?next=/studio"
              className="inline-flex rounded-xl bg-gradient-to-r from-orange-600 to-orange-500 px-5 py-3 text-sm font-semibold text-white shadow-[0_16px_38px_-16px_rgba(249,115,22,0.9)] transition hover:from-orange-500 hover:to-orange-400"
            >
              Log in to write
            </Link>
            <Link
              href="/upload"
              className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08]"
            >
              Upload an existing file
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const inputClass = "w-full rounded-xl border border-white/10 bg-[#08162b] px-3.5 py-2.5 text-sm font-normal text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-orange-400/60 focus:outline-none focus:ring-4 focus:ring-orange-500/15";
  const saveMessage = saveState === "saving"
    ? "Saving locally..."
    : saveState === "saved" && savedAt
      ? `Saved in this browser at ${savedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
      : saveState === "error"
        ? "Local autosave is unavailable in this browser. Use Download .txt to keep a copy."
        : "Autosave starts as you write.";

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-8 text-slate-100 sm:px-8">
      <header className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#1b1b3a]/95 via-[#0b1b32]/95 to-[#091729]/90 p-5 shadow-[0_32px_90px_-45px_rgba(2,8,23,0.98)] sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-orange-500/15 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-indigo-500/15 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0 max-w-3xl">
            <p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-orange-300">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-300 shadow-[0_0_10px_rgba(253,186,116,0.9)]" />
              Writing Studio
            </p>
            <h1 className="mt-2 text-2xl font-black leading-tight tracking-tight text-white sm:text-4xl">
              Write your book in ReadIt
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Build your manuscript in chapters, revise it at your own pace, then send it through the same private draft,
              validation, and final review flow as an uploaded file.
            </p>
            <p className="mt-1.5 text-xs leading-5 text-slate-400">
              By submitting, you agree to our{" "}
              <Link href={LEGAL_LINKS.terms} className="font-semibold text-blue-300 underline decoration-blue-300/40 underline-offset-2 transition hover:text-blue-200">
                Terms &amp; Conditions
              </Link>
              ,{" "}
              <Link href={LEGAL_LINKS.privacy} className="font-semibold text-blue-300 underline decoration-blue-300/40 underline-offset-2 transition hover:text-blue-200">
                Privacy Policy
              </Link>
              , and{" "}
              <Link href={LEGAL_LINKS.contentPolicy} className="font-semibold text-blue-300 underline decoration-blue-300/40 underline-offset-2 transition hover:text-blue-200">
                Content Policy
              </Link>
              .
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/upload"
              className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08]"
            >
              Upload a file instead
            </Link>
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              disabled={submitting}
              className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50"
            >
              New draft
            </button>
          </div>
        </div>
      </header>

      {uploadBlockedReason && (
        <p role="status" className="mt-4 rounded-2xl border border-amber-400/25 bg-amber-400/[0.08] p-4 text-sm leading-6 text-amber-100">
          {uploadBlockedReason}
        </p>
      )}

      <form onSubmit={submitBook} className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid gap-6">
          <section className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-42px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Words</p>
                <p className="mt-1 text-xl font-black tracking-tight text-white">{stats.words.toLocaleString()}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Chapters</p>
                <p className="mt-1 text-xl font-black tracking-tight text-white">{stats.chapters}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Est. pages</p>
                <p className="mt-1 text-xl font-black tracking-tight text-white">{stats.estimatedPages || "—"}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Est. read</p>
                <p className="mt-1 text-xl font-black tracking-tight text-white">
                  {stats.readingMinutes ? `${stats.readingMinutes} min` : "—"}
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
              <p
                aria-live="polite"
                className={`text-xs leading-5 ${
                  saveState === "error" ? "text-amber-200/85" : "text-slate-400"
                }`}
              >
                {saveMessage} · {manuscriptSizeLabel}
              </p>
              <button
                type="button"
                onClick={downloadManuscript}
                disabled={submitting}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Download .txt
              </button>
            </div>
          </section>

          <section aria-labelledby="manuscript-heading" className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-42px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="manuscript-heading" className="text-lg font-black tracking-tight text-white">Manuscript</h2>
                <p className="mt-1 text-xs leading-5 text-slate-400">
                  Leave a heading blank to use &ldquo;Chapter 1&rdquo;, &ldquo;Chapter 2&rdquo;, and so on. Separate paragraphs with a blank line.
                </p>
              </div>
              <span className="rounded-full border border-white/10 bg-white/[0.035] px-3 py-1 text-xs font-semibold text-slate-300">
                {chapters.length} {chapters.length === 1 ? "chapter card" : "chapter cards"}
              </span>
            </div>

            <div className="mt-5 grid gap-4">
              {chapters.map((chapter, index) => (
                <article key={chapter.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full border border-orange-400/25 bg-orange-500/10 text-xs font-black text-orange-200">
                        {index + 1}
                      </span>
                      Chapter {index + 1}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-xs font-medium text-slate-500">
                        {countStudioWords(chapter.content).toLocaleString()} words
                      </span>
                      <button
                        type="button"
                        onClick={() => moveChapter(index, -1)}
                        disabled={index === 0 || submitting}
                        aria-label={`Move chapter ${index + 1} up`}
                        title="Move chapter up"
                        className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => moveChapter(index, 1)}
                        disabled={index === chapters.length - 1 || submitting}
                        aria-label={`Move chapter ${index + 1} down`}
                        title="Move chapter down"
                        className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => removeChapter(chapter.id)}
                        disabled={chapters.length === 1 || submitting}
                        aria-label={`Remove chapter ${index + 1}`}
                        className="rounded-lg border border-rose-400/15 bg-rose-500/[0.06] px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <label className="mt-4 grid gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Chapter heading (optional)
                    <input
                      value={chapter.title}
                      onChange={(event) => updateChapter(chapter.id, { title: event.target.value })}
                      placeholder={`Chapter ${index + 1}`}
                      maxLength={120}
                      disabled={submitting}
                      className={`${inputClass} normal-case tracking-normal`}
                    />
                  </label>
                  <label className="mt-3 grid gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Chapter text
                    <textarea
                      value={chapter.content}
                      onChange={(event) => updateChapter(chapter.id, { content: event.target.value })}
                      placeholder="Start writing here..."
                      rows={14}
                      disabled={submitting}
                      className={`${inputClass} min-h-[260px] resize-y font-serif text-base leading-8 normal-case tracking-normal`}
                    />
                  </label>
                </article>
              ))}
            </div>

            <button
              type="button"
              onClick={addChapter}
              disabled={submitting}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-orange-400/25 bg-orange-500/10 px-4 py-3 text-sm font-semibold text-orange-100 transition hover:bg-orange-500/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span aria-hidden="true" className="text-lg leading-none">+</span>
              Add another chapter
            </button>
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <section aria-labelledby="studio-details-heading" className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-42px_rgba(2,8,23,0.95)] backdrop-blur">
            <h2 id="studio-details-heading" className="text-lg font-black tracking-tight text-white">Book details</h2>
            <div className="mt-4 grid gap-4">
              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Book title
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  required
                  maxLength={200}
                  disabled={submitting}
                  className={inputClass}
                />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Author name
                <input
                  value={author}
                  onChange={(event) => setAuthor(event.target.value)}
                  maxLength={120}
                  disabled={submitting}
                  className={inputClass}
                />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Subtitle
                <input
                  value={subtitle}
                  onChange={(event) => setSubtitle(event.target.value)}
                  maxLength={200}
                  disabled={submitting}
                  className={inputClass}
                />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-2 text-sm font-semibold text-slate-200">
                  Category
                  <select
                    value={genre}
                    onChange={(event) => setGenre(event.target.value)}
                    disabled={submitting}
                    className={inputClass}
                  >
                    {PUBLISHING_GENRES.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-2 text-sm font-semibold text-slate-200">
                  Language
                  <input
                    value={language}
                    onChange={(event) => setLanguage(event.target.value)}
                    maxLength={20}
                    placeholder="en"
                    disabled={submitting}
                    className={inputClass}
                  />
                </label>
              </div>
              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Description
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={4}
                  maxLength={3000}
                  disabled={submitting}
                  className={`${inputClass} resize-y`}
                />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Rights holder
                <input
                  value={rightsHolder}
                  onChange={(event) => setRightsHolder(event.target.value)}
                  maxLength={160}
                  placeholder="Defaults to the author name"
                  disabled={submitting}
                  className={inputClass}
                />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Book cover (optional)
                <input
                  key={coverInputKey}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={submitting}
                  onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)}
                  className="w-full rounded-xl border border-white/10 bg-[#08162b] px-3 py-2.5 text-xs text-slate-300"
                />
                <span className="text-xs font-normal leading-5 text-slate-500">
                  JPG, PNG, or WebP up to 3 MB. You can replace it during final review.
                </span>
              </label>
            </div>
          </section>

          <section aria-labelledby="studio-submit-heading" className="rounded-3xl border border-cyan-400/20 bg-gradient-to-br from-cyan-500/[0.12] via-blue-500/[0.08] to-transparent p-5 shadow-[0_28px_70px_-42px_rgba(2,8,23,0.95)]">
            <h2 id="studio-submit-heading" className="text-lg font-black tracking-tight text-white">Rights &amp; submission</h2>
            <div className="mt-4 grid gap-3">
              <label className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-sm leading-6 text-slate-300">
                <input
                  type="checkbox"
                  checked={rightsConfirmed}
                  onChange={(event) => setRightsConfirmed(event.target.checked)}
                  required
                  disabled={submitting}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] accent-orange-500"
                />
                <span>I confirm I created this work or hold the rights to publish it.</span>
              </label>
              <label className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-sm leading-6 text-slate-300">
                <input
                  type="checkbox"
                  checked={agreementAccepted}
                  onChange={(event) => setAgreementAccepted(event.target.checked)}
                  required
                  disabled={submitting}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] accent-orange-500"
                />
                <span>
                  I accept the{" "}
                  <Link href={LEGAL_LINKS.contentPolicy} className="font-semibold text-blue-300 underline decoration-blue-300/40 underline-offset-2">
                    ReadIt Content Policy
                  </Link>{" "}
                  and understand the book will be public after final review.
                </span>
              </label>
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-400">
              Your manuscript is saved as a private draft. On the final review page you&apos;ll confirm metadata, rights,
              Terms, and Privacy before publishing.
            </p>
            <button
              type="submit"
              disabled={submitting || !canUpload}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-600 to-orange-500 px-5 py-3 text-sm font-bold text-white shadow-[0_18px_40px_-18px_rgba(249,115,22,0.9)] transition hover:from-orange-500 hover:to-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 16V5m0 0L8 9m4-4 4 4M5 19h14" />
              </svg>
              {submitStageLabel(submitStage)}
            </button>
            <p className="mt-2 text-center text-xs text-slate-500">
              Same validation and final review as an uploaded .txt file.
            </p>
          </section>
        </aside>
      </form>

      <ConfirmDialog
        open={resetOpen}
        title="Start a new draft?"
        description={
          <>
            This clears the manuscript saved in this browser so you can start fresh. Any books you already submitted
            remain in My submissions and are not deleted.
          </>
        }
        confirmLabel="Clear local draft"
        cancelLabel="Keep writing"
        tone="danger"
        busy={submitting}
        onConfirm={resetLocalDraft}
        onCancel={() => setResetOpen(false)}
      />
    </main>
  );
}
