"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import { LEGAL_LINKS } from "../lib/legalLinks";
import {
  PUBLISHING_GENRES,
  isPublishedUploadStatus,
  scanStatusLabel,
  uploadStatusLabel,
} from "../lib/publishing";
import {
  DEFAULT_STORY_VOICE_SELECTION,
  createStoryUtterance,
  getStoryDeviceVoiceOptions,
  getStoryVoiceDescription,
  getStoryVoiceLabel,
  getStoryVoicePresetOptions,
  loadStoryVoiceSelection,
  saveStoryVoiceSelection,
} from "../lib/storyVoices";
import { showErrorToast, showToast } from "../lib/toast";

type ReviewUpload = {
  id: string;
  user_id: string;
  title: string;
  subtitle: string | null;
  author_display: string | null;
  description: string | null;
  language: string;
  genre: string;
  file_path: string;
  file_format: string;
  original_file_name: string | null;
  mime_type: string | null;
  file_size_bytes: number | string | null;
  cover_path: string | null;
  cover_mime_type: string | null;
  cover_preview_url: string | null;
  status: string;
  scan_status: string;
  scan_engine: string | null;
  scan_reason: string | null;
  quarantine_reason: string | null;
  duplicate_of: string | null;
  parsed_page_count: number;
  parsed_chapter_count: number;
  rights_confirmed: boolean;
  rights_confirmed_at: string | null;
  agreement_version: string;
  terms_version: string | null;
  privacy_version: string | null;
  ready_at: string | null;
  publish_requested_at: string | null;
  published_at: string | null;
  resulting_work_id: string | null;
  created_at: string;
  updated_at: string;
};

type ReviewPayload = {
  upload: ReviewUpload;
  parsed: {
    chapters: Array<{ index: number; title: string; page_count: number; content?: string }>;
    preview: string;
    warnings: string[];
  };
  versions: { agreement: string; terms: string; privacy: string };
  viewer: { is_owner: boolean; is_moderator: boolean; can_publish: boolean };
  instant_publish_enabled: boolean;
  publish_eligible: boolean;
  blockers: Array<{ code: string; message: string }>;
};

type PublishResult = {
  work_id?: string;
  public_url?: string;
  status?: string;
  reason_code?: string;
  message?: string;
  error?: boolean | string;
  scan_status?: string;
};

function formatBytes(value: number | string | null) {
  const bytes = Number(value ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return "Unknown size";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function statusTone(status: string) {
  if (isPublishedUploadStatus(status)) return "border-emerald-400/25 bg-emerald-500/10 text-emerald-200";
  if (status === "ready") return "border-cyan-400/25 bg-cyan-500/10 text-cyan-200";
  if (status === "scanning" || status === "draft") return "border-blue-400/25 bg-blue-500/10 text-blue-200";
  if (status === "quarantined" || status === "blocked" || status === "rejected") {
    return "border-rose-400/25 bg-rose-500/10 text-rose-200";
  }
  return "border-amber-400/25 bg-amber-400/10 text-amber-200";
}

function scanTone(scanStatus: string) {
  if (scanStatus === "clean") return "border-emerald-400/25 bg-emerald-500/10 text-emerald-200";
  if (scanStatus === "scanning" || scanStatus === "pending") {
    return "border-blue-400/25 bg-blue-500/10 text-blue-200";
  }
  if (scanStatus === "skipped") return "border-white/10 bg-white/[0.04] text-slate-300";
  return "border-rose-400/25 bg-rose-500/10 text-rose-200";
}

const inputClass = "w-full rounded-xl border border-white/10 bg-[#08162b] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 transition focus:border-cyan-400/60 focus:outline-none focus:ring-4 focus:ring-cyan-500/10";

export default function UploadReview({ uploadId }: { uploadId: string }) {
  const router = useRouter();
  const [review, setReview] = useState<ReviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [retryingValidation, setRetryingValidation] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverInputKey, setCoverInputKey] = useState(0);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [authorDisplay, setAuthorDisplay] = useState("");
  const [description, setDescription] = useState("");
  const [language, setLanguage] = useState("en");
  const [genre, setGenre] = useState("novels");
  const [chapterDrafts, setChapterDrafts] = useState<Array<{ title: string; content: string }>>([]);
  const [editingText, setEditingText] = useState(false);
  const [savingText, setSavingText] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [storyVoice, setStoryVoice] = useState(DEFAULT_STORY_VOICE_SELECTION);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [contentPolicyAccepted, setContentPolicyAccepted] = useState(false);
  const pollAttempts = useRef(0);
  const previewUtterance = useRef<SpeechSynthesisUtterance | null>(null);

  const applyReview = (payload: ReviewPayload) => {
    setReview(payload);
    setTitle(payload.upload.title);
    setSubtitle(payload.upload.subtitle ?? "");
    setAuthorDisplay(payload.upload.author_display ?? "");
    setDescription(payload.upload.description ?? "");
    setLanguage(payload.upload.language || "en");
    setGenre(payload.upload.genre || "novels");
    setChapterDrafts(payload.parsed.chapters.map((chapter) => ({
      title: chapter.title,
      content: chapter.content ?? "",
    })));
    setEditingText(false);
    setRightsConfirmed(Boolean(payload.upload.rights_confirmed_at));
    setTermsAccepted(payload.upload.terms_version === payload.versions.terms);
    setPrivacyAccepted(payload.upload.privacy_version === payload.versions.privacy);
    setContentPolicyAccepted(false);
  };

  const loadReview = async (options: { silent?: boolean } = {}) => {
    if (!options.silent) setLoading(true);
    setLoadError(null);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) {
        throw new Error("Your session expired. Sign in again.");
      }
      const response = await fetch(`/api/uploads/${uploadId}/review`, {
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
        cache: "no-store",
      });
      const result = await response.json() as ReviewPayload & { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not load this upload.");
      applyReview(result);
      if (result.upload.scan_status === "scanning" || result.upload.status === "scanning") {
        setPolling(true);
        if (!options.silent) {
          pollAttempts.current = 0;
          setPollTimedOut(false);
        }
      } else {
        setPolling(false);
        setPollTimedOut(false);
      }
    } catch (error) {
      if (options.silent) {
        setPolling(false);
        showToast(error instanceof Error ? error.message : "Could not refresh the scan status.", { tone: "info" });
      } else {
        setLoadError(error instanceof Error ? error.message : "Could not load this upload.");
      }
    } finally {
      if (!options.silent) setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadReview();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadId]);

  useEffect(() => {
    if (!polling) return;
    if (pollAttempts.current >= 30) {
      setPolling(false);
      setPollTimedOut(true);
      showToast("This check is taking longer than expected. Retry validation from this page when you’re ready.", { tone: "info" });
      return;
    }
    const timer = window.setTimeout(() => {
      pollAttempts.current += 1;
      void loadReview({ silent: true });
    }, 2000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polling, review?.upload.updated_at]);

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

  useEffect(() => () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    previewUtterance.current = null;
  }, []);

  const patchReview = async (payload: Record<string, unknown>) => {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) throw new Error("Your session expired. Sign in again.");
    const response = await fetch(`/api/uploads/${uploadId}/review`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${sessionData.session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const result = await response.json() as { error?: string };
    if (!response.ok) throw new Error(result.error || "Could not save these review details.");
  };

  const saveMetadata = async () => {
    if (!review || saving || savingText || publishing) return;
    setSaving(true);
    try {
      const canSendChapters = review.viewer.is_owner
        && !isPublishedUploadStatus(review.upload.status)
        && chapterDrafts.length > 0;
      await patchReview({
        title,
        subtitle,
        author_display: authorDisplay,
        description,
        language,
        genre,
        ...(canSendChapters ? { chapters: chapterDrafts } : {}),
        rights_confirmed: rightsConfirmed,
        terms_accepted: termsAccepted,
        privacy_accepted: privacyAccepted,
      });
      showToast("Review details saved.");
      await loadReview({ silent: true });
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "", "Could not save these review details.");
    } finally {
      setSaving(false);
    }
  };

  const updateChapterDraft = (index: number, field: "title" | "content", value: string) => {
    setChapterDrafts((current) => current.map((chapter, chapterIndex) => (
      chapterIndex === index ? { ...chapter, [field]: value } : chapter
    )));
  };

  const addChapterDraft = () => {
    setChapterDrafts((current) => [...current, { title: `Chapter ${current.length + 1}`, content: "" }]);
  };

  const removeChapterDraft = (index: number) => {
    setChapterDrafts((current) => (
      current.length <= 1 ? current : current.filter((_, chapterIndex) => chapterIndex !== index)
    ));
  };

  const cancelTextEditing = () => {
    if (!review) return;
    setChapterDrafts(review.parsed.chapters.map((chapter) => ({
      title: chapter.title,
      content: chapter.content ?? "",
    })));
    setEditingText(false);
  };

  const saveBookText = async () => {
    if (!review || savingText || saving || publishing) return;
    if (chapterDrafts.length === 0) {
      showToast("Add at least one chapter before saving.", { tone: "error" });
      return;
    }
    setSavingText(true);
    try {
      await patchReview({
        title,
        subtitle,
        author_display: authorDisplay,
        description,
        language,
        genre,
        chapters: chapterDrafts,
        rights_confirmed: rightsConfirmed,
        terms_accepted: termsAccepted,
        privacy_accepted: privacyAccepted,
      });
      showToast("Book text saved. Pages were re-paginated.");
      setEditingText(false);
      await loadReview({ silent: true });
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "", "Could not save the book text.");
    } finally {
      setSavingText(false);
    }
  };

  const retryValidation = async () => {
    if (!review || !review.viewer.is_owner || retryingValidation) return;
    setRetryingValidation(true);
    setPublishError(null);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) throw new Error("Your session expired. Sign in again.");
      const response = await fetch(`/api/uploads/${uploadId}/validate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });
      const result = await response.json() as {
        status?: string;
        reason?: string | null;
        error?: string;
      };
      if (response.status === 202) {
        pollAttempts.current = 0;
        setPollTimedOut(false);
        setPolling(true);
        showToast("Validation is already running. This page will check again shortly.", { tone: "info" });
        await loadReview({ silent: true });
        return;
      }
      if (!response.ok) {
        throw new Error(result.error || "Could not validate this upload. Please try again.");
      }
      pollAttempts.current = 0;
      setPollTimedOut(false);
      setPolling(false);
      showToast(
        result.status === "ready"
          ? "The upload passed validation. Finish the final review to publish it."
          : result.reason || "Validation finished. Review the result on this page.",
        { tone: result.status === "ready" ? "success" : "info" },
      );
      await loadReview({ silent: true });
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "", "Could not validate this upload. Please try again.");
      await loadReview({ silent: true });
    } finally {
      setRetryingValidation(false);
    }
  };

  const uploadCover = async () => {
    if (!review || !coverFile || coverUploading) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(coverFile.type) || coverFile.size > 3 * 1024 * 1024) {
      showToast("The cover must be a JPG, PNG, or WebP image up to 3 MB.", { tone: "error" });
      return;
    }
    setCoverUploading(true);
    try {
      const extension = coverFile.type === "image/png" ? "png" : coverFile.type === "image/webp" ? "webp" : "jpg";
      const path = `${review.upload.user_id}/${crypto.randomUUID()}.${extension}`;
      const { error: storageError } = await supabase.storage
        .from("book-covers-pending")
        .upload(path, coverFile, { contentType: coverFile.type, upsert: false });
      if (storageError) throw new Error(storageError.message);
      await patchReview({ cover_path: path, cover_mime_type: coverFile.type });
      setCoverFile(null);
      setCoverInputKey((value) => value + 1);
      showToast("Cover updated.");
      await loadReview({ silent: true });
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "", "Could not upload the cover.");
    } finally {
      setCoverUploading(false);
    }
  };

  const publish = async () => {
    if (!review || publishing || savingText) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const canSendChapters = review.viewer.is_owner
        && !isPublishedUploadStatus(review.upload.status)
        && chapterDrafts.length > 0;
      await patchReview({
        title,
        subtitle,
        author_display: authorDisplay,
        description,
        language,
        genre,
        ...(canSendChapters ? { chapters: chapterDrafts } : {}),
        rights_confirmed: rightsConfirmed,
        terms_accepted: termsAccepted,
        privacy_accepted: privacyAccepted,
      });

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) throw new Error("Your session expired. Sign in again.");
      const response = await fetch(`/api/uploads/${uploadId}/publish`, {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });
      const result = await response.json() as PublishResult;
      if (response.status === 202 || result.reason_code === "scan_in_progress") {
        setPolling(true);
        setPollTimedOut(false);
        pollAttempts.current = 0;
        showToast("Scanning the file. This page will update shortly.", { tone: "info" });
        return;
      }
      if (!response.ok || typeof result.work_id !== "string") {
        const message = result.message || (typeof result.error === "string" ? result.error : "Could not publish this book.");
        const reasonCode = typeof result.reason_code === "string" && result.reason_code
          ? `${result.reason_code}: `
          : "";
        setPublishError(`${reasonCode}${message}`);
        showToast(message, { tone: "error" });
        await loadReview({ silent: true });
        return;
      }
      showToast("Your book is published. Opening it now.");
      router.push(result.public_url || `/works/${result.work_id}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not publish this book.";
      setPublishError(message);
      showErrorToast(message, "Could not publish this book.");
    } finally {
      setPublishing(false);
    }
  };

  const stopPreview = () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    previewUtterance.current = null;
    setPreviewPlaying(false);
  };

  const speakPreview = () => {
    const preview = (chapterDrafts[0]?.content.trim() || review?.parsed.preview || "").slice(0, 2000);
    if (!preview) return;
    if (!("speechSynthesis" in window)) {
      showToast("Text-to-speech is not supported in this browser.", { tone: "error" });
      return;
    }
    window.speechSynthesis.cancel();
    const voices = availableVoices.length > 0 ? availableVoices : window.speechSynthesis.getVoices();
    const utterance = createStoryUtterance(preview, storyVoice, voices, language || "en");
    utterance.onstart = () => setPreviewPlaying(true);
    utterance.onend = () => {
      if (previewUtterance.current !== utterance) return;
      previewUtterance.current = null;
      setPreviewPlaying(false);
    };
    utterance.onerror = (event) => {
      if (previewUtterance.current !== utterance) return;
      previewUtterance.current = null;
      setPreviewPlaying(false);
      if (event.error !== "canceled" && event.error !== "interrupted") {
        showErrorToast("", "Text-to-speech could not play this preview.");
      }
    };
    previewUtterance.current = utterance;
    window.speechSynthesis.speak(utterance);
    showToast(`Playing preview with ${getStoryVoiceLabel(storyVoice, voices)}.`, { tone: "info" });
  };

  const handleStoryVoiceChange = (value: string) => {
    setStoryVoice(value);
    saveStoryVoiceSelection(value);
    if (previewPlaying) stopPreview();
  };

  if (loading) {
    return (
      <main className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-slate-100 sm:px-8">
        <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 text-slate-300 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)]">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-400/30 border-t-cyan-400" aria-hidden="true" />
          Loading final review...
        </div>
      </main>
    );
  }

  if (!review) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl px-4 py-12 text-slate-100 sm:px-8">
        <div className="rounded-3xl border border-rose-400/20 bg-rose-500/[0.06] p-8 shadow-[0_28px_70px_-40px_rgba(2,8,23,0.95)]">
          <h1 className="text-2xl font-black text-white">Review unavailable</h1>
          <p className="mt-3 text-sm leading-6 text-rose-100/80">{loadError ?? "This upload could not be loaded."}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={() => void loadReview()} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500">
              Try again
            </button>
            <Link href="/upload" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08]">
              Back to uploads
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const published = isPublishedUploadStatus(review.upload.status);
  const canEditContent = review.viewer.is_owner && !published;
  const isScanning = review.upload.status === "scanning" || review.upload.scan_status === "scanning";
  const canRetryValidation = review.viewer.is_owner
    && !published
    && ["draft", "scanning"].includes(review.upload.status);
  const hardBlockers = review.blockers.filter(
    (blocker) => blocker.code !== "rights_required" && blocker.code !== "terms_required",
  );
  const canPublish = review.viewer.can_publish
    && !published
    && hardBlockers.length === 0
    && rightsConfirmed
    && termsAccepted
    && privacyAccepted
    && contentPolicyAccepted
    && !publishing
    && !savingText
    && !retryingValidation;
  const firstPagePreview = (chapterDrafts[0]?.content.trim() || review.parsed.preview || "").slice(0, 2000);
  const presetVoiceOptions = getStoryVoicePresetOptions();
  const deviceVoiceOptions = getStoryDeviceVoiceOptions(availableVoices);

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-8 text-slate-100 sm:px-8">
      <header className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#0d2240]/95 via-[#0b1b32]/95 to-[#091729]/90 p-5 shadow-[0_32px_90px_-45px_rgba(2,8,23,0.98)] sm:p-8">
        <div aria-hidden="true" className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-cyan-400/15 blur-3xl" />
        <div aria-hidden="true" className="absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-blue-600/15 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-300">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.9)]" />
              Final review &amp; publish
            </p>
            <h1 className="mt-2 max-w-3xl text-2xl font-black leading-tight tracking-tight text-white sm:text-4xl">
              {review.upload.title}
            </h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-400">
              <span className="truncate">{review.upload.original_file_name || review.upload.file_path.split("/").pop()}</span>
              <span aria-hidden="true">·</span>
              <span className="uppercase">{review.upload.file_format}</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(review.upload.file_size_bytes)}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className={`rounded-full border px-3 py-1 text-xs font-bold ${statusTone(review.upload.status)}`}>
              {uploadStatusLabel(review.upload.status)}
            </span>
            <span className={`rounded-full border px-3 py-1 text-xs font-bold ${scanTone(review.upload.scan_status)}`}>
              {scanStatusLabel(review.upload.scan_status)}
            </span>
          </div>
        </div>
      </header>

      {isScanning && (
        <section
          aria-live="polite"
          className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm sm:p-5 ${
            pollTimedOut
              ? "border-amber-400/25 bg-amber-400/[0.08] text-amber-100"
              : "border-blue-400/25 bg-blue-500/[0.08] text-blue-100"
          }`}
        >
          <div className="flex min-w-0 items-start gap-3">
            {!pollTimedOut && (
              <span
                className="mt-0.5 h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-cyan-400/30 border-t-cyan-400"
                aria-hidden="true"
              />
            )}
            <div>
              <p className="font-bold">
                {pollTimedOut ? "Validation is taking longer than expected" : "Checking your upload..."}
              </p>
              <p className="mt-1 text-sm leading-6 opacity-80">
                {pollTimedOut
                  ? "You can retry the check without uploading the file again."
                  : "We’re parsing, formatting, and checking this book. This page will update automatically."}
              </p>
            </div>
          </div>
          {review.viewer.is_owner && (
            <button
              type="button"
              onClick={() => void retryValidation()}
              disabled={retryingValidation}
              className="rounded-xl border border-blue-300/30 bg-blue-500/15 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-500/25 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {retryingValidation ? "Checking..." : "Retry validation"}
            </button>
          )}
        </section>
      )}

      {!isScanning && (review.upload.scan_reason || review.upload.quarantine_reason) && (
        <section className="mt-5 rounded-2xl border border-amber-400/25 bg-amber-400/[0.08] p-4 text-sm leading-6 text-amber-100 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-bold">This upload needs attention</p>
              <p className="mt-1 text-amber-100/85">{review.upload.quarantine_reason || review.upload.scan_reason}</p>
            </div>
            {canRetryValidation && (
              <button
                type="button"
                onClick={() => void retryValidation()}
                disabled={retryingValidation}
                className="rounded-xl border border-amber-300/30 bg-amber-400/15 px-4 py-2 text-sm font-semibold text-amber-50 transition hover:bg-amber-400/25 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {retryingValidation ? "Checking..." : "Retry validation"}
              </button>
            )}
          </div>
          {review.viewer.is_owner && ["quarantined", "rejected", "blocked"].includes(review.upload.status) && (
            <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
              <Link href="/upload" className="rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-white transition hover:bg-white/[0.1]">
                Upload a corrected file
              </Link>
              <Link href="/studio" className="rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-white transition hover:bg-white/[0.1]">
                Open Writing Studio
              </Link>
            </div>
          )}
          {review.viewer.is_moderator && (
            <p className="mt-2 text-xs text-amber-100/60">Moderator tools are available on the uploads administration page.</p>
          )}
        </section>
      )}

      {review.blockers.length > 0 && !published && (
        <section aria-labelledby="publish-blockers" className="mt-5 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-4 shadow-[0_24px_60px_-38px_rgba(2,8,23,0.95)] sm:p-5">
          <h2 id="publish-blockers" className="text-sm font-bold uppercase tracking-[0.14em] text-slate-300">
            Before publishing
          </h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {review.blockers.map((blocker) => (
              <li key={blocker.code} className="flex gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 text-sm leading-5 text-slate-300">
                <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                <span>{blocker.message}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid gap-6">
          <section className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-42px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-black tracking-tight text-white">Book details</h2>
              <span className="text-xs font-medium text-slate-500">Saved to your upload, not the public reader until publish.</span>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="grid gap-2 text-sm font-semibold text-slate-200 sm:col-span-2">
                Title
                <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} className={inputClass} />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Subtitle
                <input value={subtitle} onChange={(event) => setSubtitle(event.target.value)} maxLength={200} className={inputClass} />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Author name
                <input value={authorDisplay} onChange={(event) => setAuthorDisplay(event.target.value)} maxLength={120} className={inputClass} />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Language
                <input value={language} onChange={(event) => setLanguage(event.target.value)} maxLength={20} placeholder="en" className={inputClass} />
              </label>
              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Category
                <select value={genre} onChange={(event) => setGenre(event.target.value)} className={inputClass}>
                  {PUBLISHING_GENRES.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-2 text-sm font-semibold text-slate-200 sm:col-span-2">
                Description
                <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} maxLength={3000} className={`${inputClass} resize-y`} />
              </label>
            </div>
          </section>

          <section className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-42px_rgba(2,8,23,0.95)] backdrop-blur sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black tracking-tight text-white">Parsed content</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Fix wording, OCR mistakes, or chapter breaks before publishing. Page counts are recalculated on the server.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-semibold">
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-slate-300">{review.upload.parsed_page_count} pages</span>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-slate-300">{review.upload.parsed_chapter_count} chapters</span>
              </div>
            </div>

            {canEditContent && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
                <p className="text-xs leading-5 text-slate-400">
                  {editingText
                    ? "Changes are saved when you click Save text changes or Publish book."
                    : "Need to correct the text? Edit the chapter titles and paragraphs here."}
                </p>
                {editingText ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void saveBookText()}
                      disabled={savingText || saving || publishing || chapterDrafts.length === 0}
                      className="rounded-lg border border-cyan-400/30 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {savingText ? "Saving text..." : "Save text changes"}
                    </button>
                    <button
                      type="button"
                      onClick={cancelTextEditing}
                      disabled={savingText}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingText(true)}
                    disabled={publishing || saving}
                    className="rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Edit book text
                  </button>
                )}
              </div>
            )}

            <div className="mt-5 grid gap-3">
              {chapterDrafts.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-white/15 p-4 text-sm text-slate-400">No chapters are available yet.</p>
              ) : chapterDrafts.map((chapter, index) => (
                <div key={index} className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Ch. {index + 1}{!editingText && review.parsed.chapters[index] ? ` · ${review.parsed.chapters[index].page_count}p` : ""}
                    </span>
                    {editingText && canEditContent && chapterDrafts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeChapterDraft(index)}
                        disabled={savingText}
                        className="rounded-lg border border-rose-400/20 bg-rose-500/[0.08] px-2.5 py-1 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <label className="mt-3 grid gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Chapter title
                    <input
                      value={chapter.title}
                      onChange={(event) => updateChapterDraft(index, "title", event.target.value)}
                      maxLength={120}
                      disabled={!canEditContent || savingText || publishing}
                      className={`${inputClass} normal-case tracking-normal`}
                    />
                  </label>
                  {editingText ? (
                    <label className="mt-3 grid gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Chapter text
                      <textarea
                        value={chapter.content}
                        onChange={(event) => updateChapterDraft(index, "content", event.target.value)}
                        disabled={!canEditContent || savingText || publishing}
                        rows={14}
                        className={`${inputClass} min-h-[240px] resize-y font-serif text-base normal-case leading-7 tracking-normal`}
                      />
                      <span className="text-xs font-normal normal-case tracking-normal text-slate-500">
                        Separate paragraphs with a blank line. Saving formats and re-paginates the book automatically.
                      </span>
                    </label>
                  ) : (
                    <p className="mt-2 text-sm leading-6 text-slate-400">
                      {chapter.content.trim()
                        ? `${chapter.content.trim().slice(0, 260)}${chapter.content.trim().length > 260 ? "…" : ""}`
                        : "No text yet."}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {editingText && canEditContent && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={addChapterDraft}
                  disabled={savingText || publishing || chapterDrafts.length >= 500}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  + Add chapter
                </button>
              </div>
            )}

            <div className="mt-6 rounded-2xl border border-white/[0.08] bg-[#08162b] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">First-page preview</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400">
                    <span className="sr-only">Story reading voice</span>
                    <select
                      value={storyVoice}
                      onChange={(event) => handleStoryVoiceChange(event.target.value)}
                      disabled={!firstPagePreview}
                      aria-label="Story reading voice"
                      title={getStoryVoiceDescription(storyVoice, availableVoices)}
                      className="h-9 max-w-[190px] rounded-lg border border-white/10 bg-[#0b1b32] px-2.5 text-xs font-semibold text-slate-200 outline-none transition hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <optgroup label="Calm & relaxing story voices">
                        {presetVoiceOptions.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </optgroup>
                      {deviceVoiceOptions.length > 0 && (
                        <optgroup label="Device voices">
                          {deviceVoiceOptions.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>
                  {previewPlaying && (
                    <button
                      type="button"
                      onClick={stopPreview}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                    >
                      Stop
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={speakPreview}
                    disabled={!firstPagePreview}
                    className="rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {previewPlaying ? "Restart preview" : "Test text-to-speech"}
                  </button>
                </div>
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-500">
                {getStoryVoiceDescription(storyVoice, availableVoices)} Voices use your browser or device text-to-speech.
              </p>
              <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap font-sans text-sm leading-7 text-slate-300">
                {firstPagePreview || "No preview is available."}
              </pre>
            </div>

            {review.parsed.warnings.length > 0 && (
              <div className="mt-4 rounded-2xl border border-amber-400/20 bg-amber-400/[0.06] p-4 text-sm leading-6 text-amber-100/85">
                <p className="font-semibold">Parser notes</p>
                <p className="mt-1">{review.parsed.warnings.join(" ")}</p>
              </div>
            )}
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <section className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-42px_rgba(2,8,23,0.95)] backdrop-blur">
            <h2 className="text-lg font-black tracking-tight text-white">Cover</h2>
            <div className="mt-4 aspect-[2/3] overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-blue-600 via-indigo-700 to-slate-950 shadow-[0_20px_44px_-22px_rgba(0,0,0,0.9)]">
              {review.upload.cover_preview_url ? (
                // Signed private cover preview; plain img avoids next/image remote config.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={review.upload.cover_preview_url} alt={`Cover for ${review.upload.title}`} className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full items-center justify-center p-5 text-center font-serif text-lg font-bold leading-snug text-white/85">{title || review.upload.title}</span>
              )}
            </div>
            {!published && review.viewer.is_owner && (
              <div className="mt-4 grid gap-2">
                <input
                  key={coverInputKey}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)}
                  className="w-full rounded-xl border border-white/10 bg-[#08162b] px-3 py-2.5 text-xs text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => void uploadCover()}
                  disabled={!coverFile || coverUploading}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {coverUploading ? "Uploading cover..." : "Replace cover"}
                </button>
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_28px_70px_-42px_rgba(2,8,23,0.95)] backdrop-blur">
            <h2 className="text-lg font-black tracking-tight text-white">Rights &amp; terms</h2>
            <div className="mt-4 grid gap-3">
              <label className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-sm leading-6 text-slate-300">
                <input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] accent-cyan-500" />
                <span>I confirm I own this work or it is legally in the Public Domain.</span>
              </label>
              <label className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-sm leading-6 text-slate-300">
                <input
                  type="checkbox"
                  checked={termsAccepted && privacyAccepted}
                  onChange={(event) => {
                    setTermsAccepted(event.target.checked);
                    setPrivacyAccepted(event.target.checked);
                  }}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] accent-cyan-500"
                />
                <span>
                  I accept the <Link href={LEGAL_LINKS.terms} className="font-semibold text-blue-300 underline decoration-blue-300/40 underline-offset-2">Terms</Link>{" "}
                  and <Link href={LEGAL_LINKS.privacy} className="font-semibold text-blue-300 underline decoration-blue-300/40 underline-offset-2">Privacy Policy</Link>.
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-sm leading-6 text-slate-300">
                <input type="checkbox" checked={contentPolicyAccepted} onChange={(event) => setContentPolicyAccepted(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] accent-cyan-500" />
                <span>
                  I have read the <Link href={LEGAL_LINKS.contentPolicy} className="font-semibold text-blue-300 underline decoration-blue-300/40 underline-offset-2">Content Policy</Link>{" "}
                  and understand this book will be public.
                </span>
              </label>
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-500">
              Agreement {review.versions.agreement} · Terms {review.versions.terms} · Privacy {review.versions.privacy}
            </p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold text-slate-400">
              <Link href={LEGAL_LINKS.about} className="transition hover:text-white">About ReadIt</Link>
              <Link href={LEGAL_LINKS.support} className="transition hover:text-white">Support</Link>
            </div>
          </section>

          <section className="rounded-3xl border border-cyan-400/20 bg-gradient-to-br from-cyan-500/[0.12] via-blue-500/[0.08] to-transparent p-5 shadow-[0_28px_70px_-42px_rgba(2,8,23,0.95)]">
            {published ? (
              <div>
                <p className="text-sm font-bold text-emerald-200">This book is already published.</p>
                {review.upload.resulting_work_id && (
                  <Link href={`/works/${review.upload.resulting_work_id}`} className="mt-3 inline-flex rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500">
                    Open published book
                  </Link>
                )}
              </div>
            ) : (
              <>
                <h2 className="text-lg font-black tracking-tight text-white">Ready to go live?</h2>
                <p className="mt-1.5 text-sm leading-6 text-slate-300">
                  Publish runs a fast server-side gate. The file was already parsed and validated.
                </p>
                {publishError && (
                  <p role="alert" className="mt-3 rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-sm leading-5 text-rose-100">
                    {publishError}
                  </p>
                )}
                <div className="mt-4 grid gap-2">
                  <button
                    type="button"
                    onClick={() => void publish()}
                    disabled={!canPublish}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 px-4 py-3 text-sm font-bold text-white shadow-[0_18px_40px_-18px_rgba(6,182,212,0.9)] transition hover:from-cyan-400 hover:to-blue-400 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {publishing ? "Publishing..." : isScanning ? "Scanning..." : "Publish book"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveMetadata()}
                    disabled={saving || publishing || savingText}
                    className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {saving ? "Saving..." : "Save without publishing"}
                  </button>
                  {canRetryValidation && (
                    <button
                      type="button"
                      onClick={() => void retryValidation()}
                      disabled={retryingValidation}
                      className="rounded-xl border border-blue-300/25 bg-blue-400/10 px-4 py-2.5 text-sm font-semibold text-blue-100 transition hover:bg-blue-400/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {retryingValidation ? "Checking..." : "Retry validation"}
                    </button>
                  )}
                </div>
                {!review.viewer.is_owner && (
                  <p className="mt-3 text-xs leading-5 text-amber-200/80">You are viewing as a moderator. Only the uploader can publish.</p>
                )}
              </>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
