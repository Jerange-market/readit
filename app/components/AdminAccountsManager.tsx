"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import VerifiedBadge from "./VerifiedBadge";
import { showErrorToast, showToast } from "../lib/toast";

type AccountStatus = "active" | "suspended" | "banned";
type AccountRole = "user" | "moderator" | "admin";

type ManagedProfile = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  account_status: AccountStatus;
  role: AccountRole;
  created_at: string;
};

function profileName(profile: ManagedProfile) {
  return profile.display_name?.trim() || profile.username;
}

const statusLabels: Record<AccountStatus, string> = {
  active: "Active",
  suspended: "Suspended",
  banned: "Banned",
};

const statusClasses: Record<AccountStatus, string> = {
  active: "border-emerald-400/20 bg-emerald-500/10 text-emerald-200",
  suspended: "border-amber-400/20 bg-amber-500/10 text-amber-200",
  banned: "border-rose-400/20 bg-rose-500/10 text-rose-200",
};

const actionButtonClass = "rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:cursor-wait disabled:opacity-50";

export default function AdminAccountsManager() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [profiles, setProfiles] = useState<ManagedProfile[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyUsername, setBusyUsername] = useState<string | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadProfiles = useCallback(async (searchTerm: string) => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    const { data, error: listError } = await supabase.rpc("admin_list_profiles", {
      p_search: searchTerm.trim() || null,
    });
    if (currentRequest !== requestId.current) return;
    setLoading(false);
    if (listError) {
      const missingFunction = listError.code === "PGRST202"
        || listError.message.toLowerCase().includes("admin_list_profiles");
      showErrorToast(
        missingFunction
          ? "Account management is not available yet. Apply migration 202612200003 in the Supabase SQL Editor, then reload this page."
          : listError.message,
        "Could not load accounts.",
      );
      return;
    }
    setProfiles((data ?? []) as ManagedProfile[]);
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

      setViewerId(authData.user.id);
      const { data: isAdminAccess, error: adminError } = await supabase.rpc("is_readit_admin");
      if (!active) return;
      if (adminError) {
        const missingFunction = adminError.code === "PGRST202"
          || adminError.message.toLowerCase().includes("is_readit_admin");
        showErrorToast(
          missingFunction
            ? "Account management requires migration 202612200003. Apply it in the Supabase SQL Editor, then reload this page."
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
    };

    void authorize();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authorized) return;
    const timer = window.setTimeout(() => void loadProfiles(search), 300);
    return () => window.clearTimeout(timer);
  }, [authorized, loadProfiles, search]);

  const setVerification = async (profile: ManagedProfile, verified: boolean) => {
    if (!verified && !window.confirm(`Remove the verified badge from @${profile.username}?`)) return;
    setBusyUsername(profile.username);
    const { error: actionError } = await supabase.rpc("admin_set_reader_verification", {
      p_username: profile.username,
      p_verified: verified,
    });
    setBusyUsername(null);
    if (actionError) {
      showErrorToast(actionError.message, "Could not update this account's verification.");
      return;
    }
    setProfiles((current) => current.map((item) => item.user_id === profile.user_id
      ? { ...item, is_verified: verified }
      : item));
    showToast(verified
      ? `@${profile.username} is now verified. They received a congratulations notification.`
      : `@${profile.username} is no longer verified.`);
  };

  const setAccountStatus = async (profile: ManagedProfile, status: AccountStatus) => {
    const confirmation = status === "active"
      ? `Restore full access for @${profile.username}?`
      : status === "suspended"
        ? `Suspend @${profile.username}? They will be signed out and blocked from using ReadIt until restored.`
        : `Ban @${profile.username}? Their account will be blocked until an administrator restores it.`;
    if (!window.confirm(confirmation)) return;
    setBusyUsername(profile.username);
    const { error: actionError } = await supabase.rpc("admin_set_account_status", {
      p_username: profile.username,
      p_status: status,
    });
    setBusyUsername(null);
    if (actionError) {
      showErrorToast(actionError.message, "Could not update this account's status.");
      return;
    }
    setProfiles((current) => current.map((item) => item.user_id === profile.user_id
      ? { ...item, account_status: status }
      : item));
    showToast(status === "active"
      ? `@${profile.username} has been restored to active.`
      : status === "suspended"
        ? `@${profile.username} has been suspended.`
        : `@${profile.username} has been banned.`);
  };

  if (loading && authorized === null) {
    return (
      <main className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-slate-100 sm:px-8">
        <p className="text-slate-400">Loading account management...</p>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl px-4 py-10 text-slate-100 sm:px-8">
        <h1 className="text-3xl font-bold text-white">Manage accounts</h1>
        <p className="mt-4 text-slate-400">
          Sign in with an administrator account to verify readers, suspend accounts, or ban accounts.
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
          <h1 className="mt-1 text-3xl font-black tracking-tight text-white">Manage accounts</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
            Verify or unverify readers, suspend an account temporarily, or ban an account. Changes take effect immediately.
            The blue badge is a ReadIt platform designation, not legal proof of identity.{" "}
            <Link href="/verification" className="font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
              Read the verification policy
            </Link>
            .
          </p>
        </div>
        <nav aria-label="Other moderation pages" className="flex flex-wrap gap-2">
          <Link
            href="/admin/reports"
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
          >
            Reports
          </Link>
          <Link
            href="/admin/uploads"
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
          >
            Uploads
          </Link>
          <Link
            href="/admin/updates"
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
          >
            App updates
          </Link>
        </nav>
      </header>

      <section className="mt-6 rounded-2xl border border-white/10 bg-[#161d29]/75 p-4 shadow-[0_16px_40px_-30px_rgba(0,0,0,0.8)] backdrop-blur sm:p-5">
        <label className="grid gap-2 text-sm font-semibold text-slate-200">
          Search accounts
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by username or display name"
            className="w-full rounded-xl border border-white/10 bg-[#101622] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-400/60 focus:outline-none focus:ring-4 focus:ring-blue-500/15"
          />
        </label>
        <p className="mt-2 text-xs text-slate-500">
          Suspended and banned accounts are blocked from protected actions. Restore an account to make it active again.
        </p>

        {loading ? (
          <p role="status" className="py-10 text-center text-sm text-slate-400">Loading accounts...</p>
        ) : profiles.length === 0 ? (
          <p className="mt-5 rounded-xl border border-dashed border-white/15 bg-white/[0.025] p-8 text-center text-sm text-slate-400">
            No accounts match this search.
          </p>
        ) : (
          <ul className="mt-5 space-y-3">
            {profiles.map((profile) => {
              const name = profileName(profile);
              const isBusy = busyUsername === profile.username;
              const isSelf = profile.user_id === viewerId;
              return (
                <li key={profile.user_id} className="rounded-2xl border border-white/10 bg-[#101622]/65 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 via-sky-500 to-cyan-400 font-bold text-white ring-1 ring-white/15">
                        <span>{name.charAt(0).toUpperCase() || "?"}</span>
                        {profile.avatar_url && (
                          <Image
                            src={profile.avatar_url}
                            alt=""
                            fill
                            unoptimized
                            sizes="44px"
                            className="object-cover"
                            onError={(event) => {
                              event.currentTarget.style.display = "none";
                            }}
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/u/${encodeURIComponent(profile.username)}`}
                            className="inline-flex min-w-0 items-center gap-1.5 font-bold text-white transition hover:text-blue-200"
                          >
                            <span className="truncate">{name}</span>
                            {profile.is_verified && <VerifiedBadge className="h-4 w-4" />}
                          </Link>
                          {profile.role !== "user" && (
                            <span className="rounded-full border border-indigo-400/20 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-200">
                              {profile.role === "admin" ? "Admin" : "Moderator"}
                            </span>
                          )}
                          {isSelf && (
                            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                              You
                            </span>
                          )}
                        </div>
                        <p className="truncate text-sm text-slate-400">@{profile.username}</p>
                      </div>
                    </div>
                    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusClasses[profile.account_status] ?? statusClasses.active}`}>
                      {statusLabels[profile.account_status] ?? profile.account_status}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3">
                    <button
                      type="button"
                      onClick={() => void setVerification(profile, !profile.is_verified)}
                      disabled={busyUsername !== null}
                      className={`${actionButtonClass} ${
                        profile.is_verified
                          ? "border-amber-400/25 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20"
                          : "border-blue-400/30 bg-blue-500/15 text-blue-100 hover:bg-blue-500/25"
                      }`}
                    >
                      {profile.is_verified ? "Unverify" : "Verify"}
                    </button>

                    {!isSelf && profile.account_status === "active" && (
                      <>
                        <button
                          type="button"
                          onClick={() => void setAccountStatus(profile, "suspended")}
                          disabled={busyUsername !== null}
                          className={`${actionButtonClass} border-amber-400/25 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20`}
                        >
                          Suspend account
                        </button>
                        <button
                          type="button"
                          onClick={() => void setAccountStatus(profile, "banned")}
                          disabled={busyUsername !== null}
                          className={`${actionButtonClass} border-rose-400/25 bg-rose-500/10 text-rose-100 hover:bg-rose-500/20`}
                        >
                          Ban account
                        </button>
                      </>
                    )}

                    {!isSelf && profile.account_status === "suspended" && (
                      <>
                        <button
                          type="button"
                          onClick={() => void setAccountStatus(profile, "active")}
                          disabled={busyUsername !== null}
                          className={`${actionButtonClass} border-emerald-400/25 bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/20`}
                        >
                          Restore account
                        </button>
                        <button
                          type="button"
                          onClick={() => void setAccountStatus(profile, "banned")}
                          disabled={busyUsername !== null}
                          className={`${actionButtonClass} border-rose-400/25 bg-rose-500/10 text-rose-100 hover:bg-rose-500/20`}
                        >
                          Ban account
                        </button>
                      </>
                    )}

                    {!isSelf && profile.account_status === "banned" && (
                      <button
                        type="button"
                        onClick={() => void setAccountStatus(profile, "active")}
                        disabled={busyUsername !== null}
                        className={`${actionButtonClass} border-emerald-400/25 bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/20`}
                      >
                        Unban account
                      </button>
                    )}

                    {isBusy && <span className="text-xs font-medium text-slate-400">Saving...</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
