"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";

type UploadItem = {
  id: string;
  user_id: string;
  title: string;
  author_display: string | null;
  description: string | null;
  rights_holder: string;
  file_format: "txt" | "pdf" | "docx";
  cover_path: string | null;
  cover_mime_type: string | null;
  status: string;
  scan_status: "quarantined" | "clean" | "malicious";
  created_at: string;
  agreement_version: string;
  rights_confirmed: boolean;
};

export default function AdminUploadsQueue() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{
    id: string;
    text: string;
    pages: string[];
    warnings: string[];
    coverUrl: string | null;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadQueue = useCallback(async () => {
    const { data, error: queueError } = await supabase
      .from("uploads")
      .select("id, user_id, title, author_display, description, rights_holder, file_format, cover_path, cover_mime_type, status, scan_status, created_at, agreement_version, rights_confirmed")
      .eq("status", "pending")
      .order("created_at", { ascending: true });
    if (queueError) {
      setError(queueError.message);
      return;
    }
    setUploads((data ?? []) as UploadItem[]);
  }, []);

  useEffect(() => {
    let active = true;
    const authorize = async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        setError(authError.message);
        setAuthorized(false);
        setLoading(false);
        return;
      }
      if (!authData.user) {
        setAuthorized(false);
        setLoading(false);
        return;
      }
      const { data: isModerator, error: roleError } = await supabase.rpc("is_readit_moderator");
      if (!active) return;
      if (roleError) {
        setError(roleError.message);
        setAuthorized(false);
        setLoading(false);
        return;
      }
      setAuthorized(Boolean(isModerator));
      if (isModerator) await loadQueue();
      if (active) setLoading(false);
    };
    void authorize();
    return () => {
      active = false;
    };
  }, [loadQueue]);

  const previewUpload = async (upload: UploadItem) => {
    if (upload.scan_status !== "clean") {
      setError("This file is quarantined and cannot be previewed until it passes a malware scan.");
      return;
    }
    setBusyId(upload.id);
    setError("");
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) {
      setBusyId(null);
      setError(sessionError?.message ?? "Sign in again before parsing this upload.");
      return;
    }
    let parseResponse: Response;
    try {
      parseResponse = await fetch("/api/parse-upload", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ upload_id: upload.id }),
      });
    } catch (requestError) {
      setBusyId(null);
      setError(requestError instanceof Error ? requestError.message : "Could not contact the upload parser.");
      return;
    }

    let parseResult: {
      pages?: string[];
      warnings?: string[];
      error?: string;
    };
    try {
      parseResult = await parseResponse.json() as typeof parseResult;
    } catch {
      setBusyId(null);
      setError("The upload parser returned an invalid response.");
      return;
    }
    if (!parseResult || typeof parseResult !== "object"
      || !parseResponse.ok
      || !Array.isArray(parseResult.pages)
      || !parseResult.pages.every((page) => typeof page === "string")) {
      setBusyId(null);
      setError(parseResult.error ?? "Could not parse this uploaded file.");
      return;
    }
    let coverUrl: string | null = null;
    if (upload.cover_path) {
      const { data: signedCover, error: coverError } = await supabase.storage
        .from("book-covers-pending")
        .createSignedUrl(upload.cover_path, 300);
      if (coverError) {
        setBusyId(null);
        setError(coverError.message);
        return;
      }
      coverUrl = signedCover.signedUrl;
    }
    setPreview({
      id: upload.id,
      text: parseResult.pages.join("\n\n"),
      pages: parseResult.pages,
      warnings: parseResult.warnings ?? [],
      coverUrl,
    });
    setBusyId(null);
  };

  const approveUpload = async (upload: UploadItem) => {
    if (upload.scan_status !== "clean" || preview?.id !== upload.id) {
      setError("This upload must pass a malware scan and be previewed before it can be approved.");
      return;
    }
    setBusyId(upload.id);
    setError("");
    setNotice("");

    let publicCoverUrl: string | null = null;
    let publicCoverPath: string | null = null;
    if (upload.cover_path && upload.cover_mime_type) {
      const { data: coverFile, error: coverDownloadError } = await supabase.storage
        .from("book-covers-pending")
        .download(upload.cover_path);
      if (coverDownloadError) {
        setBusyId(null);
        setError(coverDownloadError.message);
        return;
      }
      publicCoverPath = `${upload.id}/cover`;
      const { error: publicCoverError } = await supabase.storage
        .from("book-covers")
        .upload(publicCoverPath, coverFile, {
          contentType: upload.cover_mime_type,
          upsert: false,
        });
      if (publicCoverError) {
        setBusyId(null);
        setError(publicCoverError.message);
        return;
      }
      publicCoverUrl = supabase.storage.from("book-covers").getPublicUrl(publicCoverPath).data.publicUrl;
    }

    const { data: workId, error: approvalError } = await supabase.rpc("approve_book_upload", {
      p_upload_id: upload.id,
      p_pages: preview.pages,
      p_cover_url: publicCoverUrl,
    });
    setBusyId(null);
    if (approvalError) {
      if (publicCoverPath) {
        const { error: cleanupError } = await supabase.storage.from("book-covers").remove([publicCoverPath]);
        setError(cleanupError
          ? `${approvalError.message}; public cover cleanup failed: ${cleanupError.message}`
          : approvalError.message);
      } else {
        setError(approvalError.message);
      }
      return;
    }
    setUploads((current) => current.filter((item) => item.id !== upload.id));
    setPreview((current) => current?.id === upload.id ? null : current);
    window.dispatchEvent(new Event("readit-moderation-updated"));
    let noticeText = `Approved “${upload.title}”. The published book is available at /works/${workId}.`;
    if (upload.cover_path) {
      const { error: cleanupError } = await supabase.storage
        .from("book-covers-pending")
        .remove([upload.cover_path]);
      if (cleanupError) noticeText += ` Private cover cleanup failed: ${cleanupError.message}`;
    }
    setNotice(noticeText);
  };

  const rejectUpload = async (upload: UploadItem) => {
    setBusyId(upload.id);
    setError("");
    setNotice("");
    const { error: rejectionError } = await supabase.rpc("reject_book_upload", {
      p_upload_id: upload.id,
      p_reviewer_note: notes[upload.id] ?? "",
    });
    setBusyId(null);
    if (rejectionError) {
      setError(rejectionError.message);
      return;
    }
    setUploads((current) => current.filter((item) => item.id !== upload.id));
    setPreview((current) => current?.id === upload.id ? null : current);
    window.dispatchEvent(new Event("readit-moderation-updated"));
    let noticeText = `Rejected “${upload.title}”. The submitter can see your note.`;
    if (upload.cover_path) {
      const { error: cleanupError } = await supabase.storage
        .from("book-covers-pending")
        .remove([upload.cover_path]);
      if (cleanupError) noticeText += ` Private cover cleanup failed: ${cleanupError.message}`;
    }
    setNotice(noticeText);
  };

  if (loading) {
    return (
      <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-100 sm:px-8">
        <p className="text-slate-400">Loading moderation queue...</p>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-100 sm:px-8">
        <h1 className="text-3xl font-bold text-white">Upload moderation</h1>
        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
        {!error && <p className="mt-4 text-slate-400">Sign in with an assigned moderator account to access this page.</p>}
        <Link href="/login" className="mt-4 inline-block font-semibold text-blue-300 hover:text-blue-200 hover:underline">Log in</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-100 sm:px-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-white">Upload moderation</h1>
        <p className="mt-2 text-slate-400">Review rights attestations and book text before publishing.</p>
      </div>

      {error && <p role="alert" className="mt-5 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
      {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</p>}

      {uploads.length === 0 && !error ? (
        <p className="mt-8 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 text-slate-400 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur">There are no submissions awaiting review.</p>
      ) : uploads.length > 0 ? (
        <ul className="mt-8 space-y-5">
          {uploads.map((upload) => (
            <li key={upload.id} className="rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">{upload.title}</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {upload.author_display ? `By ${upload.author_display} · ` : ""}
                    Rights holder: {upload.rights_holder} · Submitted {new Date(upload.created_at).toLocaleString()}
                  </p>
                </div>
                <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-200">pending</span>
              </div>
              {upload.description && <p className="mt-3 whitespace-pre-wrap text-slate-300">{upload.description}</p>}
              <p className="mt-3 text-sm text-slate-400">
                Format: {upload.file_format.toUpperCase()} · Rights confirmed: {upload.rights_confirmed ? "yes" : "no"} · Agreement: {upload.agreement_version}
              </p>
              {upload.scan_status !== "clean" && (
                <p role="status" className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-sm text-amber-200">
                  Quarantined: this file has not passed a malware scan. The scanner is not configured, so preview and approval are disabled.
                </p>
              )}

              {preview?.id === upload.id && (
                <div className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr]">
                  {preview.coverUrl && (
                    <Image
                      src={preview.coverUrl}
                      alt={`Cover submitted for ${upload.title}`}
                      width={128}
                      height={192}
                      unoptimized
                      className="rounded-lg border border-white/10 object-cover"
                    />
                  )}
                  <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-xl border border-white/[0.08] bg-[#08162b] p-4 text-sm text-slate-300">
                    {preview.text}
                  </pre>
                  {preview.warnings.length > 0 && (
                    <p className="text-sm text-amber-200 sm:col-span-2">
                      Parser notes: {preview.warnings.join(" ")}
                    </p>
                  )}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-3">
                <button onClick={() => void previewUpload(upload)} disabled={busyId === upload.id || upload.scan_status !== "clean"}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50">
                  {upload.scan_status !== "clean"
                    ? "Waiting for malware scan"
                    : preview?.id === upload.id
                      ? "Reload preview"
                      : "Preview extracted text"}
                </button>
                <button onClick={() => void approveUpload(upload)}
                  disabled={busyId === upload.id || !upload.rights_confirmed || upload.scan_status !== "clean" || preview?.id !== upload.id}
                  className="rounded-xl border border-emerald-400/20 bg-emerald-600/90 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_14px_34px_-14px_rgba(16,185,129,0.7)] transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50">
                  {busyId === upload.id ? "Working..." : upload.scan_status !== "clean" ? "Quarantined" : preview?.id === upload.id ? "Approve and publish" : "Preview before approval"}
                </button>
              </div>

              <label className="mt-5 grid gap-2 text-sm font-semibold text-slate-200">
                Rejection note (required to reject)
                <textarea value={notes[upload.id] ?? ""}
                  onChange={(event) => setNotes((current) => ({ ...current, [upload.id]: event.target.value }))}
                  rows={2} maxLength={2000} className="rounded-xl border border-white/10 bg-[#08162b] px-3 py-2.5 font-normal text-slate-100 placeholder:text-slate-500 focus:border-blue-400/70 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  placeholder="Explain what needs to change before resubmission." />
              </label>
              <button onClick={() => void rejectUpload(upload)} disabled={busyId === upload.id}
                className="mt-3 rounded-xl border border-rose-400/20 bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50">
                Reject submission
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
