"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../supabase";

type ReportType = "content" | "copyright";

export default function BookReportForm({
  workId,
  workTitle,
}: {
  workId: string;
  workTitle: string;
}) {
  const [userId, setUserId] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [reportType, setReportType] = useState<ReportType>("content");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("other");
  const [details, setDetails] = useState("");
  const [claimantName, setClaimantName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [copyrightedWorkDescription, setCopyrightedWorkDescription] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [goodFaithConfirmed, setGoodFaithConfirmed] = useState(false);
  const [electronicSignature, setElectronicSignature] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const loadUser = async () => {
      const { data, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError) {
        setError(authError.message);
        return;
      }
      setUserId(data.user?.id ?? null);
      setVerified(Boolean(data.user?.email_confirmed_at));
    };
    void loadUser();
    return () => {
      active = false;
    };
  }, []);

  const submitReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!userId || !verified) {
      setError("Sign in and verify your email before submitting a report.");
      return;
    }

    setBusy(true);
    const { error: submitError } = await supabase.from("content_reports").insert({
      work_id: workId,
      reporter_id: userId,
      report_type: reportType,
      reason: reportType === "copyright" ? "other" : reason,
      details: details.trim(),
      claimant_name: reportType === "copyright" ? claimantName.trim() : null,
      contact_email: reportType === "copyright" ? contactEmail.trim() : null,
      copyrighted_work_description: reportType === "copyright" ? copyrightedWorkDescription.trim() : null,
      source_url: reportType === "copyright" ? sourceUrl.trim() || null : null,
      good_faith_confirmed: reportType === "copyright" && goodFaithConfirmed,
      electronic_signature: reportType === "copyright" ? electronicSignature.trim() : null,
    });
    setBusy(false);
    if (submitError) {
      setError(submitError.message);
      return;
    }

    setNotice("Your report was submitted privately to the ReadIt moderation team. You can track its status in My Reports.");
    setDetails("");
    setOpen(false);
    setGoodFaithConfirmed(false);
  };

  return (
    <section aria-labelledby={`book-report-${workId}`} className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
      <h2 id={`book-report-${workId}`} className="font-semibold text-slate-900">Report a concern</h2>
      <p className="mt-1 text-sm text-slate-600">
        Report a problem with this book or submit a copyright claim. Claims are reviewed privately.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => {
          setReportType("content");
          setOpen(true);
          setError("");
        }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Report this book
        </button>
        <button type="button" onClick={() => {
          setReportType("copyright");
          setOpen(true);
          setError("");
        }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Submit a copyright claim
        </button>
        {userId && <Link href="/reports" className="rounded-lg px-3 py-2 text-sm font-semibold text-blue-700 hover:underline">My reports</Link>}
      </div>

      {notice && <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {error && !open && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {open && (
        <form onSubmit={submitReport} className="mt-4 grid gap-3 border-t border-slate-200 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">
                {reportType === "copyright" ? "Copyright claim" : "Report book content"}
              </h3>
              <p className="text-sm text-slate-600">Book: {workTitle}</p>
            </div>
            <button type="button" aria-label="Close report form" onClick={() => setOpen(false)}
              className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">Close</button>
          </div>

          {!userId ? (
            <p className="text-sm text-slate-700">
              <Link href="/login" className="font-semibold text-blue-700 hover:underline">Log in</Link> to submit a report.
            </p>
          ) : !verified ? (
            <p className="text-sm text-amber-800">Verify your email before submitting a report.</p>
          ) : (
            <>
              {reportType === "content" ? (
                <label className="grid gap-1 text-sm font-medium">
                  Reason
                  <select value={reason} onChange={(event) => setReason(event.target.value)} className="rounded-lg border p-2">
                    <option value="spam">Spam or misleading promotion</option>
                    <option value="harmful">Harmful or inappropriate content</option>
                    <option value="misleading">Misleading book information</option>
                    <option value="other">Other concern</option>
                  </select>
                </label>
              ) : (
                <>
                  <label className="grid gap-1 text-sm font-medium">
                    Your name or rights-holder organization
                    <input required minLength={2} maxLength={160} value={claimantName}
                      onChange={(event) => setClaimantName(event.target.value)} className="rounded-lg border p-2" />
                  </label>
                  <label className="grid gap-1 text-sm font-medium">
                    Contact email
                    <input required type="email" maxLength={320} value={contactEmail}
                      onChange={(event) => setContactEmail(event.target.value)} className="rounded-lg border p-2" />
                  </label>
                  <label className="grid gap-1 text-sm font-medium">
                    Describe the copyrighted work and your rights in it
                    <textarea required minLength={10} maxLength={3000} rows={3}
                      value={copyrightedWorkDescription} onChange={(event) => setCopyrightedWorkDescription(event.target.value)}
                      className="rounded-lg border p-3" />
                  </label>
                  <label className="grid gap-1 text-sm font-medium">
                    Link to the original work (optional)
                    <input type="url" maxLength={2000} value={sourceUrl}
                      onChange={(event) => setSourceUrl(event.target.value)} className="rounded-lg border p-2" />
                  </label>
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input required type="checkbox" checked={goodFaithConfirmed}
                      onChange={(event) => setGoodFaithConfirmed(event.target.checked)} className="mt-1" />
                    <span>I have a good-faith belief that this use is not authorized by the rights holder, their agent, or law.</span>
                  </label>
                  <label className="grid gap-1 text-sm font-medium">
                    Electronic signature (type your full name)
                    <input required minLength={2} maxLength={160} value={electronicSignature}
                      onChange={(event) => setElectronicSignature(event.target.value)} className="rounded-lg border p-2" />
                  </label>
                </>
              )}

              <label className="grid gap-1 text-sm font-medium">
                {reportType === "copyright" ? "Details of the claimed infringement" : "Details"}
                <textarea required minLength={10} maxLength={5000} rows={4} value={details}
                  onChange={(event) => setDetails(event.target.value)}
                  className="rounded-lg border p-3"
                  placeholder="Explain what is wrong and where moderators can find it." />
              </label>
              {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
              <p className="text-xs text-slate-500">
                This report is sent to ReadIt moderators and is not shown publicly. The form does not provide legal advice.
              </p>
              <button type="submit" disabled={busy}
                className="w-fit rounded-lg bg-orange-600 px-4 py-2.5 font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                {busy ? "Submitting..." : "Submit privately"}
              </button>
            </>
          )}
        </form>
      )}
    </section>
  );
}
