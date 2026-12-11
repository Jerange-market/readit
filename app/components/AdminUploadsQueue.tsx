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
  file_path: string;
  cover_path: string | null;
  cover_mime_type: string | null;
  status: string;
  created_at: string;
  agreement_version: string;
  rights_confirmed: boolean;
};

function splitIntoPages(text: string) {
  return text.trim().match(/[\s\S]{1,20000}/gu)?.map((page) => page.trim()).filter(Boolean) ?? [];
}

export default function AdminUploadsQueue() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ id: string; text: string; coverUrl: string | null } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadQueue = useCallback(async () => {
    const { data, error: queueError } = await supabase
      .from("uploads")
      .select("id, user_id, title, author_display, description, rights_holder, file_path, cover_path, cover_mime_type, status, created_at, agreement_version, rights_confirmed")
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
    setBusyId(upload.id);
    setError("");
    const { data, error: downloadError } = await supabase.storage
      .from("book-uploads")
      .download(upload.file_path);
    setBusyId(null);
    if (downloadError) {
      setError(downloadError.message);
      return;
    }
    let coverUrl: string | null = null;
    if (upload.cover_path) {
      const { data: signedCover, error: coverError } = await supabase.storage
        .from("book-covers-pending")
        .createSignedUrl(upload.cover_path, 300);
      if (coverError) {
        setError(coverError.message);
        return;
      }
      coverUrl = signedCover.signedUrl;
    }
    setPreview({ id: upload.id, text: await data.text(), coverUrl });
  };

  const approveUpload = async (upload: UploadItem) => {
    setBusyId(upload.id);
    setError("");
    setNotice("");
    const { data: file, error: downloadError } = await supabase.storage
      .from("book-uploads")
      .download(upload.file_path);
    if (downloadError) {
      setBusyId(null);
      setError(downloadError.message);
      return;
    }
    const text = (await file.text()).replace(/^\uFEFF/, "").trim();
    const pages = splitIntoPages(text);
    if (pages.length === 0) {
      setBusyId(null);
      setError("This file is empty and cannot be approved.");
      return;
    }
    if (pages.length > 500) {
      setBusyId(null);
      setError("This file is too large to convert into reader pages.");
      return;
    }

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
      p_pages: pages,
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
    return <main className="mx-auto min-h-screen max-w-5xl p-8">Loading moderation queue...</main>;
  }

  if (!authorized) {
    return (
      <main className="mx-auto min-h-screen max-w-5xl p-8">
        <h1 className="text-3xl font-bold">Upload moderation</h1>
        {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
        {!error && <p className="mt-4 text-slate-600">Sign in with an assigned moderator account to access this page.</p>}
        <Link href="/login" className="mt-4 inline-block text-blue-700 hover:underline">Log in</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl bg-[#fffaf4] px-4 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Upload moderation</h1>
          <p className="mt-2 text-slate-600">Review rights attestations and book text before publishing.</p>
        </div>
        <Link href="/admin/movies" className="font-semibold text-blue-700 hover:underline">Manage movie links</Link>
      </div>

      {error && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-5 rounded-lg bg-green-50 p-3 text-green-800">{notice}</p>}

      {uploads.length === 0 && !error ? (
        <p className="mt-8 rounded-xl bg-white p-5 text-slate-600">There are no submissions awaiting review.</p>
      ) : uploads.length > 0 ? (
        <ul className="mt-8 space-y-5">
          {uploads.map((upload) => (
            <li key={upload.id} className="rounded-2xl border border-orange-100 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">{upload.title}</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {upload.author_display ? `By ${upload.author_display} · ` : ""}
                    Rights holder: {upload.rights_holder} · Submitted {new Date(upload.created_at).toLocaleString()}
                  </p>
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">pending</span>
              </div>
              {upload.description && <p className="mt-3 whitespace-pre-wrap text-slate-700">{upload.description}</p>}
              <p className="mt-3 text-sm text-slate-600">
                Rights confirmed: {upload.rights_confirmed ? "yes" : "no"} · Agreement: {upload.agreement_version}
              </p>

              {preview?.id === upload.id && (
                <div className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr]">
                  {preview.coverUrl && (
                    <Image
                      src={preview.coverUrl}
                      alt={`Cover submitted for ${upload.title}`}
                      width={128}
                      height={192}
                      unoptimized
                      className="rounded-lg border object-cover"
                    />
                  )}
                  <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm text-slate-800">
                    {preview.text}
                  </pre>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-3">
                <button onClick={() => void previewUpload(upload)} disabled={busyId === upload.id}
                  className="rounded-lg border px-4 py-2 font-semibold hover:bg-slate-50 disabled:opacity-50">
                  {preview?.id === upload.id ? "Reload preview" : "Preview text"}
                </button>
                <button onClick={() => void approveUpload(upload)}
                  disabled={busyId === upload.id || !upload.rights_confirmed || preview?.id !== upload.id}
                  className="rounded-lg bg-green-700 px-4 py-2 font-semibold text-white hover:bg-green-800 disabled:opacity-50">
                  {busyId === upload.id ? "Working..." : preview?.id === upload.id ? "Approve and publish" : "Preview before approval"}
                </button>
              </div>

              <label className="mt-5 grid gap-2 text-sm font-semibold text-slate-800">
                Rejection note (required to reject)
                <textarea value={notes[upload.id] ?? ""}
                  onChange={(event) => setNotes((current) => ({ ...current, [upload.id]: event.target.value }))}
                  rows={2} maxLength={2000} className="rounded-lg border p-3 font-normal"
                  placeholder="Explain what needs to change before resubmission." />
              </label>
              <button onClick={() => void rejectUpload(upload)} disabled={busyId === upload.id}
                className="mt-3 rounded-lg border border-red-200 px-4 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                Reject submission
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
