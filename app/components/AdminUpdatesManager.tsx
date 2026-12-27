"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { APP_VERSION, type AppReleasePlatform } from "../lib/appUpdates";
import { showErrorToast, showToast } from "../lib/toast";
import { supabase } from "../supabase";

type ReleaseRow = {
  id: string;
  version: string;
  title: string;
  notes: string;
  platform: AppReleasePlatform;
  download_url: string | null;
  is_required: boolean;
  published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

type ReleaseForm = {
  version: string;
  title: string;
  notes: string;
  platform: AppReleasePlatform;
  download_url: string;
  is_required: boolean;
  published: boolean;
};

const EMPTY_FORM: ReleaseForm = {
  version: "",
  title: "",
  notes: "",
  platform: "all",
  download_url: "",
  is_required: false,
  published: true,
};

const PLATFORM_LABELS: Record<AppReleasePlatform, string> = {
  all: "All apps",
  web: "Web",
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
  ios: "iOS",
  android: "Android",
};

const INPUT_CLASS = "w-full rounded-xl border border-white/10 bg-[#101622] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-400/60 focus:outline-none focus:ring-4 focus:ring-blue-500/15";
const SECONDARY_BUTTON_CLASS = "rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:cursor-wait disabled:opacity-50";

function isMissingReleasesTable(error: { code?: string | null; message?: string | null }) {
  const message = error.message?.toLowerCase() ?? "";
  return error.code === "42P01"
    || error.code === "PGRST205"
    || message.includes("app_releases");
}

export default function AdminUpdatesManager() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [releases, setReleases] = useState<ReleaseRow[]>([]);
  const [form, setForm] = useState<ReleaseForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const loadReleases = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("app_releases")
      .select("id, version, title, notes, platform, download_url, is_required, published, published_at, created_at, updated_at")
      .order("created_at", { ascending: false });

    setLoading(false);
    if (error) {
      if (isMissingReleasesTable(error)) {
        setTableMissing(true);
        return;
      }
      showErrorToast(error.message, "Could not load app updates.");
      return;
    }
    setTableMissing(false);
    setReleases((data ?? []) as ReleaseRow[]);
  }, []);

  useEffect(() => {
    let active = true;

    const authorize = async () => {
      setLoading(true);
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError && authError.name !== "AuthSessionMissingError") {
        showErrorToast(authError.message, "Could not check your sign-in state.");
        setAuthorized(false);
        setLoading(false);
        return;
      }
      if (!authData.user) {
        setAuthorized(false);
        setLoading(false);
        return;
      }

      const { data: isAdminAccess, error: adminError } = await supabase.rpc("is_readit_admin");
      if (!active) return;
      if (adminError) {
        const missingFunction = adminError.code === "PGRST202"
          || adminError.message.toLowerCase().includes("is_readit_admin");
        showErrorToast(
          missingFunction
            ? "App updates require migration 202612200003. Apply it in the Supabase SQL Editor, then reload this page."
            : adminError.message,
          "Could not verify administrator access.",
        );
        setAuthorized(false);
        setLoading(false);
        return;
      }
      if (!isAdminAccess) {
        setAuthorized(false);
        setLoading(false);
        return;
      }

      setAuthorized(true);
      if (active) await loadReleases();
    };

    void authorize();
    return () => {
      active = false;
    };
  }, [loadReleases]);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
  };

  const startEditing = (release: ReleaseRow) => {
    setEditingId(release.id);
    setForm({
      version: release.version,
      title: release.title,
      notes: release.notes,
      platform: release.platform,
      download_url: release.download_url ?? "",
      is_required: release.is_required,
      published: release.published,
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const saveRelease = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const version = form.version.trim().replace(/^v/i, "");
    const title = form.title.trim();
    const notes = form.notes.trim();

    if (!/^\d+(\.\d+){0,2}$/.test(version)) {
      showErrorToast("Use a numeric version such as 1.1.0.", "Invalid version.");
      return;
    }
    if (!title) {
      showErrorToast("Add a short title for the update.", "Title required.");
      return;
    }
    if (title.length > 120) {
      showErrorToast("Keep the title under 120 characters.", "Title too long.");
      return;
    }
    if (notes.length > 4000) {
      showErrorToast("Keep the release notes under 4,000 characters.", "Notes too long.");
      return;
    }

    let downloadUrl: string | null = form.download_url.trim() || null;
    if (downloadUrl) {
      try {
        const parsed = new URL(downloadUrl);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Unsupported protocol");
      } catch {
        showErrorToast("Enter a full http:// or https:// link, or leave it blank.", "Invalid update link.");
        return;
      }
    } else {
      downloadUrl = null;
    }

    setSaving(true);
    const now = new Date().toISOString();
    const existing = editingId ? releases.find((item) => item.id === editingId) : null;
    const payload = {
      version,
      title,
      notes,
      platform: form.platform,
      download_url: downloadUrl,
      is_required: form.is_required,
      published: form.published,
      published_at: form.published ? (existing?.published_at ?? now) : null,
      updated_at: now,
    };

    const result = editingId
      ? await supabase.from("app_releases").update(payload).eq("id", editingId)
      : await supabase.from("app_releases").insert(payload);
    setSaving(false);

    if (result.error) {
      if (isMissingReleasesTable(result.error)) {
        setTableMissing(true);
      } else {
        showErrorToast(result.error.message, "Could not save this update.");
      }
      return;
    }

    showToast(editingId ? `Update v${version} saved.` : `Update v${version} created.`);
    resetForm();
    await loadReleases();
  };

  const togglePublished = async (release: ReleaseRow) => {
    const nextPublished = !release.published;
    setBusyId(release.id);
    const now = new Date().toISOString();
    const { error } = await supabase
      .from("app_releases")
      .update({
        published: nextPublished,
        published_at: nextPublished ? now : null,
        updated_at: now,
      })
      .eq("id", release.id);
    setBusyId(null);
    if (error) {
      showErrorToast(error.message, "Could not update this release.");
      return;
    }
    setReleases((current) => current.map((item) => (
      item.id === release.id
        ? { ...item, published: nextPublished, published_at: nextPublished ? now : null, updated_at: now }
        : item
    )));
    showToast(nextPublished ? `Update v${release.version} is now visible to users.` : `Update v${release.version} was unpublished.`);
  };

  const deleteRelease = async (release: ReleaseRow) => {
    if (!window.confirm(`Delete update v${release.version}? Users will no longer see this update prompt.`)) return;
    setBusyId(release.id);
    const { error } = await supabase.from("app_releases").delete().eq("id", release.id);
    setBusyId(null);
    if (error) {
      showErrorToast(error.message, "Could not delete this release.");
      return;
    }
    if (editingId === release.id) resetForm();
    setReleases((current) => current.filter((item) => item.id !== release.id));
    showToast(`Update v${release.version} deleted.`);
  };

  if (loading && authorized === null) {
    return (
      <main className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-slate-100 sm:px-8">
        <p className="text-slate-400">Loading app update settings...</p>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl px-4 py-10 text-slate-100 sm:px-8">
        <h1 className="text-3xl font-bold text-white">App updates</h1>
        <p className="mt-4 text-slate-400">
          Sign in with an administrator account to publish update notices for ReadIt users.
        </p>
        <Link href="/login" className="mt-4 inline-block font-semibold text-blue-300 hover:text-blue-200 hover:underline">
          Log in
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 text-slate-100 sm:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-300">Administration</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-white">App updates</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
            Publish release notes and an update prompt for older desktop, mobile, and web sessions.
            Users only see releases with a version newer than the version they are running.
          </p>
        </div>
        <nav aria-label="Other moderation pages" className="flex flex-wrap gap-2">
          <Link href="/admin/users" className={SECONDARY_BUTTON_CLASS}>
            Accounts
          </Link>
          <Link href="/admin/uploads" className={SECONDARY_BUTTON_CLASS}>
            Uploads
          </Link>
          <Link href="/admin/reports" className={SECONDARY_BUTTON_CLASS}>
            Reports
          </Link>
        </nav>
      </header>

      <div className="mt-5 rounded-2xl border border-blue-400/15 bg-blue-500/[0.06] px-4 py-3 text-sm leading-6 text-slate-300">
        Current web version: <span className="font-semibold text-white">v{APP_VERSION}</span>. Before you publish a
        new release, ship the matching web or store build with that version number. For example, to notify users on
        v1.0.0, publish a release with version 1.0.1.
      </div>

      {tableMissing && (
        <div className="mt-5 rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-4 text-sm leading-6 text-amber-100">
          App updates are not available yet. Apply{" "}
          <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs">supabase/migrations/202612250001_app_releases.sql</code>{" "}
          in the Supabase SQL Editor, then reload this page.
        </div>
      )}

      {!tableMissing && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <section className="rounded-2xl border border-white/10 bg-[#161d29]/75 p-4 shadow-[0_16px_40px_-30px_rgba(0,0,0,0.8)] backdrop-blur sm:p-5">
            <form ref={formRef} onSubmit={saveRelease} className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-white">
                  {editingId ? "Edit update" : "Publish an update"}
                </h2>
                {editingId && (
                  <button type="button" onClick={resetForm} className="text-xs font-semibold text-slate-400 transition hover:text-white">
                    Cancel edit
                  </button>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-2 text-sm font-semibold text-slate-200">
                  Version
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.version}
                    onChange={(event) => setForm((current) => ({ ...current, version: event.target.value }))}
                    placeholder="1.0.1"
                    className={INPUT_CLASS}
                    required
                  />
                </label>
                <label className="grid gap-2 text-sm font-semibold text-slate-200">
                  Applies to
                  <select
                    value={form.platform}
                    onChange={(event) => setForm((current) => ({ ...current, platform: event.target.value as AppReleasePlatform }))}
                    className={INPUT_CLASS}
                  >
                    {Object.entries(PLATFORM_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Title
                <input
                  type="text"
                  value={form.title}
                  onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                  placeholder="New reading and library improvements"
                  maxLength={120}
                  className={INPUT_CLASS}
                  required
                />
              </label>

              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                What&apos;s new
                <textarea
                  value={form.notes}
                  onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                  placeholder="Describe the improvements users will get after updating."
                  rows={6}
                  maxLength={4000}
                  className={`${INPUT_CLASS} resize-y`}
                />
              </label>

              <label className="grid gap-2 text-sm font-semibold text-slate-200">
                Download or store link <span className="font-normal text-slate-500">(optional)</span>
                <input
                  type="url"
                  value={form.download_url}
                  onChange={(event) => setForm((current) => ({ ...current, download_url: event.target.value }))}
                  placeholder="https://..."
                  className={INPUT_CLASS}
                />
              </label>
              <p className="-mt-2 text-xs leading-5 text-slate-500">
                For installed desktop and mobile apps, this link opens when the user chooses to update. If blank, the
                ReadIt releases page is used.
              </p>

              <div className="grid gap-2 text-sm text-slate-200">
                <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={form.published}
                    onChange={(event) => setForm((current) => ({ ...current, published: event.target.checked }))}
                    className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#101622] accent-blue-500"
                  />
                  <span>
                    <span className="block font-semibold">Visible to users</span>
                    <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                      Uncheck to save as a draft without prompting anyone.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={form.is_required}
                    onChange={(event) => setForm((current) => ({ ...current, is_required: event.target.checked }))}
                    className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#101622] accent-blue-500"
                  />
                  <span>
                    <span className="block font-semibold">Important update</span>
                    <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                      Users cannot dismiss the prompt until they update. Use sparingly.
                    </span>
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-wait disabled:opacity-60"
                >
                  {saving ? "Saving..." : editingId ? "Save changes" : "Publish update"}
                </button>
                {editingId && (
                  <button type="button" onClick={resetForm} className={SECONDARY_BUTTON_CLASS}>
                    Discard edit
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="rounded-2xl border border-white/10 bg-[#161d29]/75 p-4 shadow-[0_16px_40px_-30px_rgba(0,0,0,0.8)] backdrop-blur sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-white">All updates</h2>
              <button type="button" onClick={() => void loadReleases()} disabled={loading} className={SECONDARY_BUTTON_CLASS}>
                {loading ? "Refreshing..." : "Refresh"}
              </button>
            </div>

            {loading ? (
              <p role="status" className="py-10 text-center text-sm text-slate-400">Loading updates...</p>
            ) : releases.length === 0 ? (
              <p className="mt-5 rounded-xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
                No app updates have been created yet.
              </p>
            ) : (
              <ul className="mt-5 space-y-3">
                {releases.map((release) => {
                  const isBusy = busyId === release.id;
                  return (
                    <li key={release.id} className="rounded-2xl border border-white/10 bg-[#101622]/65 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg border border-blue-400/20 bg-blue-500/10 px-2 py-0.5 text-xs font-bold text-blue-200">
                              v{release.version}
                            </span>
                            <span className="text-xs text-slate-400">{PLATFORM_LABELS[release.platform]}</span>
                            {release.published ? (
                              <span className="rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                                Published
                              </span>
                            ) : (
                              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                                Draft
                              </span>
                            )}
                            {release.is_required && (
                              <span className="rounded-full border border-amber-400/20 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                                Required
                              </span>
                            )}
                          </div>
                          <h3 className="mt-2 font-semibold text-white">{release.title}</h3>
                          {release.notes && (
                            <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-400">{release.notes}</p>
                          )}
                          {release.download_url && (
                            <p className="mt-2 truncate text-xs text-slate-500">{release.download_url}</p>
                          )}
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button type="button" onClick={() => startEditing(release)} disabled={isBusy} className={SECONDARY_BUTTON_CLASS}>
                          Edit
                        </button>
                        <button type="button" onClick={() => void togglePublished(release)} disabled={isBusy} className={SECONDARY_BUTTON_CLASS}>
                          {release.published ? "Unpublish" : "Publish"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteRelease(release)}
                          disabled={isBusy}
                          className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-wait disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
