"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "../supabase";

type Report = {
  id: string;
  work_id: string;
  reporter_id: string;
  report_type: "content" | "copyright";
  reason: string;
  details: string;
  claimant_name: string | null;
  contact_email: string | null;
  copyrighted_work_description: string | null;
  source_url: string | null;
  good_faith_confirmed: boolean;
  electronic_signature: string | null;
  status: "submitted" | "in_review" | "resolved" | "dismissed";
  resolution_note: string | null;
  created_at: string;
  work_title?: string;
};

export default function AdminReportsQueue() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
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
      if (!isModerator) {
        setLoading(false);
        return;
      }

      const { data, error: reportsError } = await supabase.from("content_reports")
        .select("id, work_id, reporter_id, report_type, reason, details, claimant_name, contact_email, copyrighted_work_description, source_url, good_faith_confirmed, electronic_signature, status, resolution_note, created_at")
        .in("status", ["submitted", "in_review"])
        .order("created_at", { ascending: true });
      if (!active) return;
      if (reportsError) {
        setError(reportsError.message);
        setLoading(false);
        return;
      }
      const rows = data ?? [];
      const workIds = [...new Set(rows.map((report) => report.work_id))];
      let workTitles: Record<string, string> = {};
      if (workIds.length > 0) {
        const { data: works, error: worksError } = await supabase.from("works").select("id, title").in("id", workIds);
        if (!active) return;
        if (worksError) {
          setError(worksError.message);
          setLoading(false);
          return;
        }
        workTitles = Object.fromEntries((works ?? []).map((work) => [work.id, work.title]));
      }
      setReports(rows.map((report) => ({
        ...report,
        work_title: workTitles[report.work_id] ?? "Withdrawn or unavailable book",
      })) as Report[]);
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const updateReport = async (
    report: Report,
    status: "in_review" | "resolved" | "dismissed",
    removeWork = false,
  ) => {
    if (removeWork && !window.confirm(`Resolve this report and withdraw “${report.work_title}” from public reading? The book will not be deleted.`)) {
      return;
    }
    setBusyId(report.id);
    setError("");
    setNotice("");
    const note = notes[report.id] ?? "";
    const { error: updateError } = await supabase.rpc("update_content_report_status", {
      p_report_id: report.id,
      p_status: status,
      p_resolution_note: note,
      p_remove_work: removeWork,
    });
    setBusyId(null);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    window.dispatchEvent(new Event("readit-moderation-updated"));

    if (status === "in_review") {
      setReports((current) => current.map((item) => item.id === report.id
        ? { ...item, status, resolution_note: note.trim() || null }
        : item));
      setNotice("The report is marked as being reviewed. The submitter has been notified.");
    } else {
      setReports((current) => current.filter((item) => item.id !== report.id));
      setNotice(removeWork
        ? "The copyright claim was resolved and the book is no longer public. The claimant has been notified."
        : "The report was closed and the submitter has been notified.");
    }
  };

  if (loading) {
    return (
      <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-100 sm:px-8">
        <p className="text-slate-400">Loading reports...</p>
      </main>
    );
  }
  if (!authorized) {
    return (
      <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-100 sm:px-8">
        <h1 className="text-3xl font-bold text-white">Book reports and copyright claims</h1>
        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
        {!error && <p className="mt-4 text-slate-400">Sign in with an assigned moderator account to access reports.</p>}
        <Link href="/login" className="mt-4 inline-block font-semibold text-blue-300 hover:text-blue-200 hover:underline">Log in</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-100 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Book reports and copyright claims</h1>
          <p className="mt-2 text-slate-400">Claims and reports are private to the moderation team and the person who submitted them.</p>
        </div>
        <Link href="/admin/uploads" className="font-semibold text-blue-300 hover:text-blue-200 hover:underline">Upload moderation</Link>
      </div>
      {error && <p role="alert" className="mt-5 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
      {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</p>}

      {reports.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 text-slate-400 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur">There are no open reports.</p>
      ) : (
        <ul className="mt-8 space-y-5">
          {reports.map((report) => (
            <li key={report.id} className="rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-orange-300">
                    {report.report_type === "copyright" ? "Copyright claim" : `Content report · ${report.reason}`}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-white">
                    <Link href={`/works/${report.work_id}`} className="transition hover:text-orange-200 hover:underline">
                      {report.work_title}
                    </Link>
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Submitted {new Date(report.created_at).toLocaleString()} · Status: {report.status.replace("_", " ")}
                  </p>
                </div>
                <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-200">{report.status.replace("_", " ")}</span>
              </div>

              {report.report_type === "copyright" && (
                <dl className="mt-4 grid gap-2 rounded-xl border border-white/[0.08] bg-white/[0.035] p-4 text-sm text-slate-300 sm:grid-cols-2">
                  <div><dt className="font-semibold text-slate-200">Claimant</dt><dd>{report.claimant_name}</dd></div>
                  <div><dt className="font-semibold text-slate-200">Contact email</dt><dd><a href={`mailto:${report.contact_email}`} className="text-blue-300 underline hover:text-blue-200">{report.contact_email}</a></dd></div>
                  <div className="sm:col-span-2"><dt className="font-semibold text-slate-200">Claimed work and rights</dt><dd className="whitespace-pre-wrap">{report.copyrighted_work_description}</dd></div>
                  {report.source_url && <div className="sm:col-span-2"><dt className="font-semibold text-slate-200">Original work link</dt><dd className="break-all">{report.source_url}</dd></div>}
                  <div><dt className="font-semibold text-slate-200">Good-faith declaration</dt><dd>{report.good_faith_confirmed ? "Confirmed" : "Not confirmed"}</dd></div>
                  <div><dt className="font-semibold text-slate-200">Electronic signature</dt><dd>{report.electronic_signature}</dd></div>
                </dl>
              )}

              <div className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                <h3 className="text-sm font-semibold text-slate-200">Report details</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{report.details}</p>
              </div>

              <label className="mt-4 grid gap-1 text-sm font-semibold text-slate-200">
                Private resolution note (required to close)
                <textarea value={notes[report.id] ?? ""} maxLength={2000} rows={3}
                  onChange={(event) => setNotes((current) => ({ ...current, [report.id]: event.target.value }))}
                  className="rounded-xl border border-white/10 bg-[#08162b] px-3 py-2.5 font-normal text-slate-100 placeholder:text-slate-500 focus:border-blue-400/70 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  placeholder="Explain what was decided. The submitter can view this note." />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => void updateReport(report, "in_review")}
                  disabled={busyId === report.id || report.status === "in_review"}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50">
                  Mark in review
                </button>
                <button type="button" onClick={() => void updateReport(report, "resolved", true)}
                  disabled={busyId === report.id || !(notes[report.id]?.trim())}
                  className="rounded-xl bg-red-700 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-50">
                  Resolve and withdraw book
                </button>
                <button type="button" onClick={() => void updateReport(report, "resolved")}
                  disabled={busyId === report.id || !(notes[report.id]?.trim())}
                  className="rounded-xl bg-emerald-700 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50">
                  Resolve without withdrawing
                </button>
                <button type="button" onClick={() => void updateReport(report, "dismissed")}
                  disabled={busyId === report.id || !(notes[report.id]?.trim())}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-50">
                  Dismiss
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
