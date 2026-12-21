"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../supabase";
import { LEGAL_LINKS } from "../lib/legalLinks";
import { showToast } from "../lib/toast";
import { MAXIMUM_BOOK_FILE_BYTES, MAXIMUM_BOOK_FILE_SIZE_LABEL } from "../lib/uploadLimits";

type OwnUpload = {
  id: string;
  title: string;
  status: "pending" | "approved" | "rejected";
  scan_status: "quarantined" | "clean" | "malicious" | "skipped";
  reviewer_note: string | null;
  resulting_work_id: string | null;
  created_at: string;
};

const agreementVersion = "readit-upload-v2";
const formatByExtension = {
  txt: { format: "txt", mimeType: "text/plain" },
  pdf: { format: "pdf", mimeType: "application/pdf" },
  docx: {
    format: "docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
} as const;

export default function UploadSubmissionForm() {
  const [userId, setUserId] = useState<string | null>(null);
  const [canUpload, setCanUpload] = useState(false);
  const [uploads, setUploads] = useState<OwnUpload[]>([]);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [description, setDescription] = useState("");
  const [rightsHolder, setRightsHolder] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverInputKey, setCoverInputKey] = useState(0);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);

  const showUploadError = (message: string) => {
    const normalized = message.trim();
    if (!normalized) return;
    if (/row-level security policy/i.test(normalized)) {
      showToast("Upload blocked by database permissions. Apply the latest Supabase migration.", { tone: "error" });
      return;
    }
    showToast(normalized, { tone: "error" });
  };

  const loadUploads = async (id: string) => {
    const { data, error: uploadsError } = await supabase
      .from("uploads")
      .select("id, title, status, scan_status, reviewer_note, resulting_work_id, created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false });
    if (uploadsError) {
      showUploadError(uploadsError.message);
      return;
    }
    setUploads((data ?? []) as OwnUpload[]);
  };

  useEffect(() => {
    let active = true;
    const loadUser = async () => {
      const { data, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        showUploadError(authError.message);
        setLoading(false);
        return;
      }
      if (!data.user) {
        setLoading(false);
        return;
      }
      setUserId(data.user.id);
      const { data: isActive, error: eligibilityError } = await supabase.rpc("is_active_readit_user");
      if (!active) return;
      if (eligibilityError) {
        console.error("Could not check upload eligibility:", eligibilityError.message);
        setCanUpload(false);
      } else {
        setCanUpload(Boolean(isActive));
      }
      await loadUploads(data.user.id);
      if (active) setLoading(false);
    };
    void loadUser();
    return () => {
      active = false;
    };
  }, []);

  const publishUpload = async (upload: OwnUpload) => {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) {
      throw new Error(sessionError?.message ?? "Your session expired. Sign in again.");
    }

    let response: Response;
    try {
      response = await fetch("/api/publish-upload", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ upload_id: upload.id }),
      });
    } catch (requestError) {
      throw new Error(requestError instanceof Error
        ? requestError.message
        : "Could not contact the publishing service.");
    }

    let result: { work_id?: unknown; error?: unknown } = {};
    try {
      result = await response.json() as typeof result;
    } catch {
      // Keep the fallback error below when the service returns non-JSON.
    }
    if (!response.ok || typeof result.work_id !== "string") {
      throw new Error(typeof result.error === "string" ? result.error : "Could not publish this book.");
    }
    return result.work_id;
  };

  const markPublished = (uploadId: string, workId: string) => {
    setUploads((current) => current.map((item) => item.id === uploadId
      ? {
        ...item,
        status: "approved",
        scan_status: "skipped",
        reviewer_note: null,
        resulting_work_id: workId,
      }
      : item));
  };

  const publishExistingUpload = async (upload: OwnUpload) => {
    setPublishingId(upload.id);
    try {
      const workId = await publishUpload(upload);
      markPublished(upload.id, workId);
      showToast(`“${upload.title}” is live. Anyone can read it now.`);
    } catch (publishError) {
      showUploadError(publishError instanceof Error ? publishError.message : "Could not publish this book.");
    } finally {
      setPublishingId(null);
    }
  };

  const submitUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!userId || !canUpload) {
      showUploadError("Sign in with an active account to publish books.");
      return;
    }
    if (!title.trim() || !rightsHolder.trim()) {
      showUploadError("Enter a book title and rights holder.");
      return;
    }
    const extension = file?.name.toLowerCase().split(".").pop() as keyof typeof formatByExtension | undefined;
    const fileFormat = extension ? formatByExtension[extension] : undefined;
    if (!file || !fileFormat) {
      showUploadError("Choose a .txt, .pdf, or .docx book file.");
      return;
    }
    if (file.size === 0 || file.size > MAXIMUM_BOOK_FILE_BYTES) {
      showUploadError(`The book file must be between 1 byte and ${MAXIMUM_BOOK_FILE_SIZE_LABEL}.`);
      return;
    }
    if (file.type && file.type !== fileFormat.mimeType && file.type !== "application/octet-stream") {
      showUploadError("The file extension and file type do not match.");
      return;
    }
    const header = new Uint8Array(await file.slice(0, extension === "txt" ? file.size : 1024).arrayBuffer());
    if (extension === "txt") {
      try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(header);
        if (text.includes("\0")) throw new Error("Binary text file");
      } catch {
        showUploadError("The .txt file must contain valid UTF-8 text.");
        return;
      }
    } else if (extension === "pdf" && !new TextDecoder().decode(header).includes("%PDF-")) {
      showUploadError("The PDF signature is missing or invalid.");
      return;
    } else if (extension === "docx" && !(
      header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04
    )) {
      showUploadError("The DOCX file is not a valid Office document.");
      return;
    }
    if (coverFile && (
      !["image/jpeg", "image/png", "image/webp"].includes(coverFile.type)
      || coverFile.size === 0
      || coverFile.size > 3 * 1024 * 1024
    )) {
      showUploadError("The cover must be a JPG, PNG, or WebP image up to 3 MB.");
      return;
    }
    if (!rightsConfirmed || !agreementAccepted) {
      showUploadError("Confirm that you own the rights and accept the Content Policy.");
      return;
    }

    setSubmitting(true);
    const uploadPath = `${userId}/${crypto.randomUUID()}.${extension}`;
    const { error: storageError } = await supabase.storage
      .from("book-uploads")
      .upload(uploadPath, file, { contentType: fileFormat.mimeType, upsert: false });

    if (storageError) {
      setSubmitting(false);
      showUploadError(storageError.message);
      return;
    }

    let coverPath: string | null = null;
    if (coverFile) {
      const extensionByType: Record<string, string> = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
      };
      coverPath = `${userId}/${crypto.randomUUID()}.${extensionByType[coverFile.type]}`;
      const { error: coverStorageError } = await supabase.storage
        .from("book-covers-pending")
        .upload(coverPath, coverFile, { contentType: coverFile.type, upsert: false });
      if (coverStorageError) {
        const { error: cleanupError } = await supabase.storage.from("book-uploads").remove([uploadPath]);
        if (cleanupError) console.error("Uploaded book cleanup failed:", cleanupError.message);
        setSubmitting(false);
        showUploadError(coverStorageError.message);
        return;
      }
    }

    const { data: upload, error: insertError } = await supabase
      .from("uploads")
      .insert({
        user_id: userId,
        title: title.trim(),
        author_display: author.trim() || null,
        description: description.trim() || null,
        rights_holder: rightsHolder.trim(),
        file_path: uploadPath,
        cover_path: coverPath,
        cover_mime_type: coverFile?.type ?? null,
        file_format: fileFormat.format,
        rights_confirmed: true,
        agreement_version: agreementVersion,
      })
      .select("id, title, status, scan_status, reviewer_note, resulting_work_id, created_at")
      .single();

    if (insertError) {
      const cleanupErrors: string[] = [];
      const { error: textCleanupError } = await supabase.storage.from("book-uploads").remove([uploadPath]);
      if (textCleanupError) cleanupErrors.push(textCleanupError.message);
      if (coverPath) {
        const { error: coverCleanupError } = await supabase.storage.from("book-covers-pending").remove([coverPath]);
        if (coverCleanupError) cleanupErrors.push(coverCleanupError.message);
      }
      setSubmitting(false);
      if (cleanupErrors.length) console.error("Uploaded file cleanup failed:", cleanupErrors.join("; "));
      showUploadError(insertError.message);
      return;
    }

    const insertedUpload = upload as OwnUpload;
    setUploads((current) => [insertedUpload, ...current]);
    setTitle("");
    setAuthor("");
    setDescription("");
    setRightsHolder("");
    setFile(null);
    setCoverFile(null);
    setRightsConfirmed(false);
    setAgreementAccepted(false);
    setFileInputKey((current) => current + 1);
    setCoverInputKey((current) => current + 1);

    try {
      const workId = await publishUpload(insertedUpload);
      markPublished(insertedUpload.id, workId);
      showToast(`“${insertedUpload.title}” is live. Anyone can read it now.`);
    } catch (publishError) {
      console.error("Uploaded book could not be published:", publishError);
      showUploadError("The file uploaded, but publishing failed. Use “Publish now” below to retry.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl px-4 py-10 text-slate-100 sm:px-8">
        <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 text-slate-300 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)]">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-orange-400/30 border-t-orange-400" aria-hidden="true" />
          Loading uploads...
        </div>
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl px-4 py-12 text-slate-100 sm:px-8">
        <div className="rounded-3xl border border-white/10 bg-[#0b1b32]/80 p-8 shadow-[0_32px_80px_-38px_rgba(0,0,0,0.9)] backdrop-blur">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-400/20 bg-orange-500/10 text-orange-300">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V5m0 0L8 9m4-4 4 4M5 19h14" />
            </svg>
          </span>
          <h1 className="mt-4 text-3xl font-black tracking-tight text-white">Upload a book</h1>
          <p className="mt-3 text-slate-400">Log in to publish your work.</p>
          <Link
            href="/login"
            className="mt-5 inline-flex rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3 text-sm font-semibold text-white shadow-[0_16px_38px_-16px_rgba(59,130,246,0.9)] transition hover:from-blue-500 hover:to-blue-400"
          >
            Log in
          </Link>
        </div>
      </main>
    );
  }

  const inputClass = "w-full rounded-xl border border-white/10 bg-[#08162b] px-4 py-3 text-sm font-normal text-white placeholder:text-slate-500 shadow-inner shadow-black/20 transition focus:border-orange-400/60 focus:outline-none focus:ring-4 focus:ring-orange-500/15";
  const fileInputClass = "w-full rounded-xl border border-white/10 bg-[#08162b] px-3 py-3 text-sm text-slate-300 transition focus:border-orange-400/60 focus:outline-none focus:ring-4 focus:ring-orange-500/15";

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 py-8 text-slate-100 sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <span className="rounded-full border border-orange-400/20 bg-orange-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-orange-200">
          Upload a book
        </span>
      </div>

      <header className="relative mb-6 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#0d2240]/95 via-[#0b1b32]/95 to-[#091729]/90 p-5 shadow-[0_30px_80px_-40px_rgba(2,8,23,0.95)] sm:p-7">
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full bg-orange-500/15 blur-3xl" />
        <div className="relative">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-orange-300">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V5m0 0L8 9m4-4 4 4M5 19h14" />
            </svg>
            Creator pipeline
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-4xl">Upload a book</h1>
          <p className="mt-2 text-sm leading-6 text-slate-300">Books are published as soon as the file is validated. There is no review queue.</p>
          <p className="mt-1.5 text-sm text-slate-400">
            Review our{" "}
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
            </Link>{" "}
            before publishing.
          </p>
        </div>
      </header>

      <form
        onSubmit={submitUpload}
        className="grid gap-6 rounded-3xl border border-white/10 bg-[#0b1b32]/80 p-5 text-slate-100 shadow-[0_32px_80px_-38px_rgba(0,0,0,0.9)] backdrop-blur sm:p-7"
      >
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-[0.14em] text-slate-300">
            <span className="h-4 w-1 rounded-full bg-orange-400" />
            Book details
          </legend>
          <label className="grid gap-2 text-sm font-semibold text-slate-200">
            Book title
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={200}
              className={inputClass}
            />
          </label>
          <label className="grid gap-2 text-sm font-semibold text-slate-200">
            Author name
            <input
              value={author}
              onChange={(event) => setAuthor(event.target.value)}
              maxLength={120}
              className={inputClass}
            />
          </label>
          <label className="grid gap-2 text-sm font-semibold text-slate-200 sm:col-span-2">
            Description
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={3000}
              rows={3}
              className={`${inputClass} resize-y`}
            />
          </label>
          <label className="grid gap-2 text-sm font-semibold text-slate-200 sm:col-span-2">
            Rights holder
            <input
              value={rightsHolder}
              onChange={(event) => setRightsHolder(event.target.value)}
              required
              maxLength={160}
              className={inputClass}
            />
          </label>
        </fieldset>

        <fieldset className="grid gap-4 border-t border-white/[0.08] pt-6 md:grid-cols-2">
          <legend className="sr-only">Files</legend>
          <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.14em] text-slate-300 md:col-span-2">
            <span className="h-4 w-1 rounded-full bg-orange-400" />
            Files
          </p>
          <label className="grid gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-sm font-semibold text-slate-200">
            Book cover (optional)
            <input
              key={coverInputKey}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)}
              className={fileInputClass}
            />
            <span className="text-xs font-normal leading-5 text-slate-500">
              Upload a JPG, PNG, or WebP cover image up to 3 MB.
            </span>
          </label>
          <label className="grid gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-sm font-semibold text-slate-200">
            Book file
            <input
              key={fileInputKey}
              type="file"
              accept=".txt,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              required
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className={fileInputClass}
            />
            <span className="text-xs font-normal leading-5 text-slate-500">
              TXT, PDF, or DOCX; maximum {MAXIMUM_BOOK_FILE_SIZE_LABEL}. Your book is published after the text is validated.
            </span>
          </label>
        </fieldset>

        <div className="grid gap-3 border-t border-white/[0.08] pt-6">
          <label className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={(event) => setRightsConfirmed(event.target.checked)}
              required
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] accent-orange-500"
            />
            <span>I confirm I created this work or hold the rights to publish it.</span>
          </label>
          <label className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={agreementAccepted}
              onChange={(event) => setAgreementAccepted(event.target.checked)}
              required
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-[#08162b] accent-orange-500"
            />
            <span>
              I accept the{" "}
              <Link href={LEGAL_LINKS.contentPolicy} className="font-semibold text-blue-300 underline decoration-blue-300/40 underline-offset-2 transition hover:text-blue-200">
                ReadIt Content Policy
              </Link>{" "}
              and understand the book will be published publicly.
            </span>
          </label>
        </div>

        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={submitting || !canUpload}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-semibold text-white shadow-[0_16px_38px_-16px_rgba(249,115,22,0.95)] transition hover:bg-orange-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 disabled:cursor-not-allowed disabled:opacity-50 sm:w-fit"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V5m0 0L8 9m4-4 4 4M5 19h14" />
            </svg>
            {submitting ? "Publishing..." : "Publish book"}
          </button>
        </div>
      </form>

      <section id="submissions" className="mt-10 scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2.5 text-xl font-black tracking-tight text-white">
            <span aria-hidden="true" className="h-5 w-1 rounded-full bg-gradient-to-b from-orange-300 to-orange-500" />
            My submissions
          </h2>
          {uploads.length > 0 && (
            <span className="rounded-full border border-white/10 bg-white/[0.035] px-3 py-1 text-xs font-semibold text-slate-300">
              {uploads.length} {uploads.length === 1 ? "submission" : "submissions"}
            </span>
          )}
        </div>
        {uploads.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.025] p-6 text-center text-sm text-slate-400">
            You haven’t submitted any books yet.
          </div>
        ) : uploads.length > 0 ? (
          <ul className="space-y-3">
            {uploads.map((upload) => (
              <li key={upload.id} className="rounded-2xl border border-white/10 bg-[#0b1b32]/70 p-4 shadow-[0_24px_60px_-38px_rgba(2,8,23,0.95)] backdrop-blur sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-white">{upload.title}</h3>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      upload.status === "approved"
                        ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-200"
                        : upload.status === "rejected"
                          ? "border-rose-400/20 bg-rose-500/10 text-rose-200"
                          : "border-amber-400/20 bg-amber-400/10 text-amber-200"
                    }`}
                  >
                    {upload.status === "approved" ? "published" : upload.status}
                  </span>
                </div>
                {upload.status === "pending" && (
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <p className="text-sm leading-6 text-amber-200/85">
                      This book has not been published yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => void publishExistingUpload(upload)}
                      disabled={publishingId === upload.id}
                      className="rounded-lg border border-amber-300/25 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-400/20 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {publishingId === upload.id ? "Publishing..." : "Publish now"}
                    </button>
                  </div>
                )}
                {upload.reviewer_note && (
                  <p className="mt-2 text-sm leading-6 text-slate-300">Moderator note: {upload.reviewer_note}</p>
                )}
                {upload.resulting_work_id && (
                  <Link
                    href={`/works/${upload.resulting_work_id}`}
                    className="mt-2 inline-block text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline"
                  >
                    Read published book
                  </Link>
                )}
                {upload.status === "rejected" && (
                  <p className="mt-2 text-sm text-slate-400">You can correct the book and submit it again above.</p>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </main>
  );
}
