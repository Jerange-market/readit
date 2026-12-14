"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../supabase";

type OwnUpload = {
  id: string;
  title: string;
  status: "pending" | "approved" | "rejected";
  scan_status: "quarantined" | "clean" | "malicious";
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
  const [verified, setVerified] = useState(false);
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
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadUploads = async (id: string) => {
    const { data, error: uploadsError } = await supabase
      .from("uploads")
      .select("id, title, status, scan_status, reviewer_note, resulting_work_id, created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false });
    if (uploadsError) {
      setError(uploadsError.message);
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
        setError(authError.message);
        setLoading(false);
        return;
      }
      if (!data.user) {
        setLoading(false);
        return;
      }
      setUserId(data.user.id);
      setVerified(Boolean(data.user.email_confirmed_at));
      await loadUploads(data.user.id);
      if (active) setLoading(false);
    };
    void loadUser();
    return () => {
      active = false;
    };
  }, []);

  const submitUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!userId || !verified) {
      setError("Sign in and verify your email before submitting a book.");
      return;
    }
    if (!title.trim() || !rightsHolder.trim()) {
      setError("Enter a book title and rights holder.");
      return;
    }
    const extension = file?.name.toLowerCase().split(".").pop() as keyof typeof formatByExtension | undefined;
    const fileFormat = extension ? formatByExtension[extension] : undefined;
    if (!file || !fileFormat) {
      setError("Choose a .txt, .pdf, or .docx book file.");
      return;
    }
    if (file.size === 0 || file.size > 1024 * 1024) {
      setError("The book file must be between 1 byte and 1 MB.");
      return;
    }
    if (file.type && file.type !== fileFormat.mimeType && file.type !== "application/octet-stream") {
      setError("The file extension and file type do not match.");
      return;
    }
    const header = new Uint8Array(await file.slice(0, extension === "txt" ? file.size : 1024).arrayBuffer());
    if (extension === "txt") {
      try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(header);
        if (text.includes("\0")) throw new Error("Binary text file");
      } catch {
        setError("The .txt file must contain valid UTF-8 text.");
        return;
      }
    } else if (extension === "pdf" && !new TextDecoder().decode(header).includes("%PDF-")) {
      setError("The PDF signature is missing or invalid.");
      return;
    } else if (extension === "docx" && !(
      header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04
    )) {
      setError("The DOCX file is not a valid Office document.");
      return;
    }
    if (coverFile && (
      !["image/jpeg", "image/png", "image/webp"].includes(coverFile.type)
      || coverFile.size === 0
      || coverFile.size > 3 * 1024 * 1024
    )) {
      setError("The cover must be a JPG, PNG, or WebP image up to 3 MB.");
      return;
    }
    if (!rightsConfirmed || !agreementAccepted) {
      setError("Confirm that you own the rights and accept the upload agreement.");
      return;
    }

    setSubmitting(true);
    const uploadPath = `${userId}/${crypto.randomUUID()}.${extension}`;
    const { error: storageError } = await supabase.storage
      .from("book-uploads")
      .upload(uploadPath, file, { contentType: fileFormat.mimeType, upsert: false });

    if (storageError) {
      setSubmitting(false);
      setError(storageError.message);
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
        setSubmitting(false);
        setError(cleanupError
          ? `${coverStorageError.message}; uploaded book cleanup failed: ${cleanupError.message}`
          : coverStorageError.message);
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
      setError(cleanupErrors.length
        ? `${insertError.message}; uploaded file cleanup failed: ${cleanupErrors.join("; ")}`
        : insertError.message);
      return;
    }

    setUploads((current) => [upload as OwnUpload, ...current]);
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
    setSubmitting(false);
    setNotice("Your book was submitted and quarantined. It cannot be reviewed or published until an automated malware scanner is configured and clears the file.");
  };

  if (loading) {
    return <main className="mx-auto min-h-screen max-w-3xl p-8">Loading uploads...</main>;
  }

  if (!userId) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl p-8">
        <h1 className="text-3xl font-bold">Submit an original book</h1>
        <p className="mt-3 text-slate-600">Log in to submit your work for review.</p>
        <Link href="/login" className="mt-4 inline-block text-blue-700 hover:underline">Log in</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-[#fffaf4] px-4 py-8 sm:px-8">
      <h1 className="text-3xl font-bold text-slate-900">Submit an original book</h1>
      <p className="mt-2 text-slate-600">Submissions go into a review queue and are not public until approved.</p>
      <p className="mt-2 text-sm text-slate-600">
        Review our <Link href="/privacy" className="text-blue-700 underline">Privacy Notice</Link> and{" "}
        <Link href="/terms" className="text-blue-700 underline">Terms of Use</Link> before submitting.
      </p>
      {!verified && (
        <p className="mt-5 rounded-lg bg-amber-50 p-4 text-amber-900">
          Verify your email before submitting a book.
        </p>
      )}

      <form onSubmit={submitUpload} className="mt-6 grid gap-4 rounded-2xl border border-orange-100 bg-white p-5 shadow-sm">
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{notice}</p>}

        <label className="grid gap-1 text-sm font-semibold text-slate-800">
          Book title
          <input value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200}
            className="rounded-lg border p-3 font-normal" />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-800">
          Author name
          <input value={author} onChange={(event) => setAuthor(event.target.value)} maxLength={120}
            className="rounded-lg border p-3 font-normal" />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-800">
          Description
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={3000} rows={3}
            className="rounded-lg border p-3 font-normal" />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-800">
          Rights holder
          <input value={rightsHolder} onChange={(event) => setRightsHolder(event.target.value)} required maxLength={160}
            className="rounded-lg border p-3 font-normal" />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-800">
          Book cover (optional)
          <input
            key={coverInputKey}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)}
            className="rounded-lg border p-3 font-normal"
          />
          <span className="font-normal text-slate-500">Upload a JPG, PNG, or WebP cover image up to 3 MB.</span>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-800">
          Book file
          <input key={fileInputKey} type="file" accept=".txt,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            className="rounded-lg border p-3 font-normal" />
          <span className="font-normal text-slate-500">TXT, PDF, or DOCX; maximum 1 MB. All submissions stay private in quarantine until a malware scanner clears them.</span>
        </label>

        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} required className="mt-1" />
          <span>I confirm I created this work or hold the rights to publish it.</span>
        </label>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={agreementAccepted} onChange={(event) => setAgreementAccepted(event.target.checked)} required className="mt-1" />
          <span>
            I accept the <Link href="/upload-agreement" className="text-blue-700 underline">ReadIt Upload Agreement</Link> (version {agreementVersion})
            and understand the book stays private until approved.
          </span>
        </label>

        <button type="submit" disabled={submitting || !verified}
          className="w-fit rounded-lg bg-orange-600 px-5 py-3 font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
          {submitting ? "Submitting..." : "Submit for review"}
        </button>
      </form>

      <section id="submissions" className="mt-10 scroll-mt-24">
        <h2 className="mb-4 text-xl font-bold text-slate-900">My submissions</h2>
        {uploads.length === 0 && !error ? (
          <p className="rounded-xl bg-white p-4 text-slate-600">You haven’t submitted any books yet.</p>
        ) : uploads.length > 0 ? (
          <ul className="space-y-3">
            {uploads.map((upload) => (
              <li key={upload.id} className="rounded-xl border border-orange-100 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">{upload.title}</h3>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    upload.status === "approved" ? "bg-green-100 text-green-800"
                      : upload.status === "rejected" ? "bg-red-100 text-red-800"
                        : "bg-amber-100 text-amber-800"
                  }`}>
                    {upload.status === "pending" && upload.scan_status === "quarantined"
                      ? "quarantined"
                      : upload.status}
                  </span>
                </div>
                {upload.scan_status === "quarantined" && upload.status === "pending" && (
                  <p className="mt-2 text-sm text-amber-800">
                    Waiting for an automated malware scanner. Moderators cannot preview or publish this file until it is cleared.
                  </p>
                )}
                {upload.reviewer_note && <p className="mt-2 text-sm text-slate-700">Moderator note: {upload.reviewer_note}</p>}
                {upload.resulting_work_id && (
                  <Link href={`/works/${upload.resulting_work_id}`} className="mt-2 inline-block text-sm font-semibold text-blue-700 hover:underline">
                    Read approved book
                  </Link>
                )}
                {upload.status === "rejected" && (
                  <p className="mt-2 text-sm text-slate-600">You can correct the book and submit it again above.</p>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </main>
  );
}
