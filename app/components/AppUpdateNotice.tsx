"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import {
  DEFAULT_RELEASE_DOWNLOAD_URL,
  detectRuntimeAppInfo,
  dismissedUpdateKey,
  selectAvailableUpdate,
  type AppRelease,
  type RuntimeAppInfo,
} from "../lib/appUpdates";


const RELEASES_QUERY_COLUMNS = "id, version, title, notes, platform, download_url, is_required, published_at";
const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

function isMissingReleasesTable(error: { code?: string | null; message?: string | null }) {
  const message = error.message?.toLowerCase() ?? "";
  return error.code === "42P01"
    || error.code === "PGRST205"
    || message.includes("app_releases");
}

export default function AppUpdateNotice() {
  const [release, setRelease] = useState<AppRelease | null>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const runtime = useMemo(() => detectRuntimeAppInfo(), []);

  const checkForUpdate = useCallback(async (info: RuntimeAppInfo) => {
    const { data, error } = await supabase
      .from("app_releases")
      .select(RELEASES_QUERY_COLUMNS)
      .eq("published", true)
      .order("published_at", { ascending: false })
      .limit(25);

    if (error) {
      if (!isMissingReleasesTable(error)) {
        console.warn("Could not check for app updates:", error.message);
      }
      return;
    }

    const nextRelease = selectAvailableUpdate((data ?? []) as AppRelease[], info);
    if (!nextRelease) {
      setRelease(null);
      return;
    }

    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(dismissedUpdateKey(info, nextRelease.id)) === "1";
    } catch {
      dismissed = false;
    }
    setRelease(dismissed && !nextRelease.is_required ? null : nextRelease);
  }, []);

  useEffect(() => {
    const info = detectRuntimeAppInfo();

    let active = true;
    const runCheck = async () => {
      if (!active) return;
      await checkForUpdate(info);
    };

    void runCheck();
    const interval = window.setInterval(() => void runCheck(), UPDATE_CHECK_INTERVAL_MS);
    const onFocus = () => void runCheck();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void runCheck();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [checkForUpdate]);

  const dismiss = useCallback(() => {
    if (!release || release.is_required) return;
    try {
      window.localStorage.setItem(dismissedUpdateKey(runtime, release.id), "1");
    } catch {
      // The prompt can still be dismissed for this session if storage is unavailable.
    }
    setRelease(null);
  }, [release, runtime]);

  useEffect(() => {
    if (!release) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    actionRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !release.is_required) dismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [release, dismiss]);

  if (!release) return null;

  const isNative = runtime.isNative;
  const downloadUrl = release.download_url?.trim() || DEFAULT_RELEASE_DOWNLOAD_URL;

  const startUpdate = () => {
    if (!isNative) {
      window.location.reload();
      return;
    }
    if (!release.is_required) dismiss();
    if (window.readitDesktop?.openExternal) {
      void window.readitDesktop.openExternal(downloadUrl);
      return;
    }
    if (isNative) {
      // Capacitor's WebView opens links outside the configured app host in
      // the system browser (for example Play Store, App Store, or GitHub releases).
      window.location.assign(downloadUrl);
      return;
    }
    window.open(downloadUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      className="readit-update-backdrop fixed inset-0 z-[160] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="readit-update-title"
        className="readit-update-dialog w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#111927] text-slate-100 shadow-[0_32px_90px_-24px_rgba(0,0,0,0.95)]"
      >
        <div className="readit-update-head border-b border-white/[0.08] px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-blue-300">
                {release.is_required ? "Required update" : "App update"}
              </p>
              <h2 id="readit-update-title" className="mt-2 font-serif text-2xl font-semibold leading-tight text-white">
                {release.title || "A new version of ReadIt is available"}
              </h2>
              <p className="mt-2 text-xs text-slate-400">
                Version {release.version} · You are on {runtime.version}
              </p>
            </div>
            {!release.is_required && (
              <button
                type="button"
                onClick={dismiss}
                aria-label="Dismiss update"
                className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            )}
          </div>
        </div>

        <div className="readit-update-body px-6 py-5">
          {release.notes.trim() ? (
            <p className="whitespace-pre-line text-sm leading-6 text-slate-300">{release.notes}</p>
          ) : (
            <p className="text-sm leading-6 text-slate-300">
              {isNative
                ? "Install the latest version to keep using ReadIt with the newest improvements."
                : "Reload ReadIt to get the newest improvements and fixes."}
            </p>
          )}

          <div className="readit-update-actions mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {!release.is_required && (
              <button
                type="button"
                onClick={dismiss}
                className="readit-update-button is-secondary rounded-xl border border-white/10 bg-white/[0.035] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
              >
                Later
              </button>
            )}
            <button
              ref={actionRef}
              type="button"
              onClick={startUpdate}
              className="readit-update-button is-primary rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
            >
              {isNative ? `Update to ${release.version}` : "Reload to update"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
