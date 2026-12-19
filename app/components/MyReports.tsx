"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "../supabase";

type Report = {
  id: string;
  work_id: string;
  report_type: "content" | "copyright";
  reason: string;
  details: string;
  status: string;
  resolution_note: string | null;
  created_at: string;
  work_title?: string;
};

export default function MyReports() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        setError(authError.message);
        setSignedIn(false);
        setLoading(false);
        return;
      }
      if (!authData.user) {
        setSignedIn(false);
        setLoading(false);
        return;
      }
      setSignedIn(true);

      const { data, error: reportsError } = await supabase.from("content_reports")
        .select("id, work_id, report_type, reason, details, status, resolution_note, created_at")
        .eq("reporter_id", authData.user.id)
        .order("created_at", { ascending: false });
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
        work_title: workTitles[report.work_id] ?? "Book no longer publicly available",
      })) as Report[]);
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl px-4 py-8 text-slate-100 sm:px-8">
        <p className="text-slate-400">Loading your reports...</p>
      </main>
    );
  }
  if (!signedIn) {
    return (
      <main className="mx-auto min-h-[70vh] max-w-4xl px-4 py-10 text-slate-100">
        <h1 className="text-3xl font-bold text-white">My reports</h1>
        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
        {!error && <p className="mt-3 text-slate-400">Log in to see reports you submitted.</p>}
        <Link href="/login" className="mt-4 inline-block font-semibold text-blue-300 hover:text-blue-200 hover:underline">Log in</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 py-8 text-slate-100 sm:px-8">
      <h1 className="text-3xl font-bold tracking-tight text-white">My reports</h1>
      <p className="mt-2 text-slate-400">Only you and ReadIt moderators can see the reports you submit.</p>
      {error && <p role="alert" className="mt-4 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
      {reports.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 text-slate-400 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur">You haven’t submitted any reports.</p>
      ) : (
        <ul className="mt-6 space-y-4">
          {reports.map((report) => (
            <li key={report.id} className="rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-orange-300">
                    {report.report_type === "copyright" ? "Copyright claim" : `Content report · ${report.reason}`}
                  </p>
                  <h2 className="mt-1 font-semibold text-white">{report.work_title}</h2>
                  <time className="mt-1 block text-xs text-slate-500" dateTime={report.created_at}>
                    Submitted {new Date(report.created_at).toLocaleString()}
                  </time>
                </div>
                <span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-xs font-semibold capitalize text-slate-200">
                  {report.status.replace("_", " ")}
                </span>
              </div>
              <p className="mt-4 whitespace-pre-wrap text-sm text-slate-300">{report.details}</p>
              {report.status === "resolved" && report.resolution_note && (
                <p className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3 text-sm text-emerald-200">
                  Moderator outcome: {report.resolution_note}
                </p>
              )}
              {report.status === "dismissed" && report.resolution_note && (
                <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-sm text-slate-300">
                  Moderator outcome: {report.resolution_note}
                </p>
              )}
              {report.status === "in_review" && report.resolution_note && (
                <p className="mt-4 rounded-xl border border-blue-400/20 bg-blue-500/10 p-3 text-sm text-blue-200">
                  Moderator note: {report.resolution_note}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
