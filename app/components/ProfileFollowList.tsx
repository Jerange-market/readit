"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import VerifiedBadge from "./VerifiedBadge";
import { showErrorToast } from "../lib/toast";

const PAGE_SIZE = 50;

type FollowListProfile = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
};

type FollowListProps = {
  username: string;
  type: "followers" | "following";
};

type FollowOwner = {
  user_id: string;
  username: string;
  display_name: string | null;
  is_verified: boolean;
};

type FollowPageResult = {
  people: FollowListProfile[];
  edgeCount: number;
  total: number | null;
  error?: string;
};

async function fetchFollowPage(
  ownerUserId: string,
  type: FollowListProps["type"],
  offset: number,
): Promise<FollowPageResult> {
  const matchColumn = type === "followers" ? "following_id" : "follower_id";
  const resultColumn = type === "followers" ? "follower_id" : "following_id";

  const { data: edges, error: edgeError, count } = await supabase
    .from("follows")
    .select("follower_id, following_id, created_at", { count: "exact" })
    .eq(matchColumn, ownerUserId)
    .order("created_at", { ascending: false })
    .order(resultColumn, { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);

  if (edgeError) {
    return { people: [], edgeCount: 0, total: null, error: edgeError.message };
  }

  const userIds = (edges ?? []).map((edge) => (
    type === "followers" ? edge.follower_id : edge.following_id
  ));
  const edgeCount = userIds.length;
  const total = typeof count === "number" ? count : null;
  if (edgeCount === 0) {
    return { people: [], edgeCount, total };
  }

  const { data: profileData, error: peopleError } = await supabase
    .from("profiles")
    .select("user_id, username, display_name, avatar_url, is_verified")
    .in("user_id", userIds);

  if (peopleError) {
    return { people: [], edgeCount, total, error: peopleError.message };
  }

  const profilesById = new Map(
    (profileData ?? []).map((person) => [person.user_id, person as FollowListProfile]),
  );
  const people = userIds.flatMap((id) => {
    const person = profilesById.get(id);
    return person ? [person] : [];
  });

  return { people, edgeCount, total };
}

export default function ProfileFollowList({ username, type }: FollowListProps) {
  const [owner, setOwner] = useState<FollowOwner | null>(null);
  const [people, setPeople] = useState<FollowListProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    let active = true;
    const requestId = ++requestIdRef.current;

    const loadFollowList = async () => {
      setLoading(true);
      setLoadingMore(false);
      setLoadFailed(false);
      setOwner(null);
      setPeople([]);
      setNextOffset(0);
      setTotal(null);
      setHasMore(false);

      const { data: ownerData, error: ownerError } = await supabase
        .from("profiles").select("user_id, username, display_name, is_verified")
        .eq("username", username).maybeSingle();
      if (!active || requestId !== requestIdRef.current) return;
      if (ownerError) {
        showErrorToast(ownerError.message, "Could not load this profile.");
        setLoadFailed(true);
        setLoading(false);
        return;
      }
      if (!ownerData) {
        showErrorToast("This profile is unavailable.");
        setLoadFailed(true);
        setLoading(false);
        return;
      }

      const ownerRow = ownerData as FollowOwner;
      setOwner(ownerRow);

      const page = await fetchFollowPage(ownerRow.user_id, type, 0);
      if (!active || requestId !== requestIdRef.current) return;
      if (page.error) {
        showErrorToast(page.error, "Could not load this list.");
        setLoadFailed(true);
        setLoading(false);
        return;
      }

      setPeople(page.people);
      setNextOffset(page.edgeCount);
      setTotal(page.total);
      setHasMore(
        page.edgeCount > 0
        && (page.total != null ? page.edgeCount < page.total : page.edgeCount === PAGE_SIZE),
      );
      setLoading(false);
    };

    void loadFollowList();
    return () => {
      active = false;
    };
  }, [type, username]);

  const loadMore = async () => {
    if (!owner || loadingMore || !hasMore) return;
    const requestId = requestIdRef.current;
    setLoadingMore(true);

    const page = await fetchFollowPage(owner.user_id, type, nextOffset);
    if (requestId !== requestIdRef.current) return;
    if (page.error) {
      showErrorToast(page.error, "Could not load more accounts.");
      setLoadingMore(false);
      return;
    }

    setPeople((current) => {
      const existing = new Set(current.map((person) => person.user_id));
      return [...current, ...page.people.filter((person) => !existing.has(person.user_id))];
    });
    const next = nextOffset + page.edgeCount;
    setNextOffset(next);
    if (page.total != null) setTotal(page.total);
    setHasMore(
      page.edgeCount > 0
      && (page.total != null ? next < page.total : page.edgeCount === PAGE_SIZE),
    );
    setLoadingMore(false);
  };

  const profileName = owner?.display_name?.trim() || owner?.username || "Reader";
  const title = type === "followers" ? "Followers" : "Following";

  return (
    <main className="min-h-screen px-4 py-8 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <Link href={`/u/${encodeURIComponent(username)}`} className="text-sm font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
          ← Back to @{owner?.username || username}
        </Link>
        <section className="mt-5 rounded-2xl border border-white/10 bg-[#0b1b32]/75 p-5 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur sm:p-7">
          <h1 className="text-2xl font-bold text-white">{title}</h1>
          <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-400">
            <span>{profileName}</span>
            {owner?.is_verified && <VerifiedBadge className="h-3.5 w-3.5" />}
            <span>&apos;s {title.toLowerCase()}</span>
          </p>

          {loading ? (
            <p role="status" className="py-10 text-center text-slate-500">Loading {title.toLowerCase()}...</p>
          ) : loadFailed && people.length === 0 ? (
            <p className="mt-5 rounded-xl border border-white/[0.08] bg-white/[0.035] p-6 text-center text-sm text-slate-400">
              This list could not be loaded right now.
            </p>
          ) : people.length === 0 ? (
            <p className="mt-5 rounded-xl border border-white/[0.08] bg-white/[0.035] p-6 text-center text-sm text-slate-400">
              No public accounts to show here yet.
            </p>
          ) : (
            <>
              <ul className="mt-5 divide-y divide-white/[0.07]">
                {people.map((person) => {
                  const name = person.display_name?.trim() || person.username;
                  return (
                    <li key={person.user_id} className="flex items-center justify-between gap-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 to-cyan-400 font-bold text-white">
                          <span>{name.charAt(0).toUpperCase() || "?"}</span>
                          {person.avatar_url && (
                            <Image
                              src={person.avatar_url}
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
                          <p className="flex min-w-0 items-center gap-1.5 font-semibold text-white">
                            <span className="truncate">{name}</span>
                            {person.is_verified && <VerifiedBadge className="h-4 w-4" />}
                          </p>
                          <p className="truncate text-sm text-slate-500">@{person.username}</p>
                        </div>
                      </div>
                      <Link href={`/u/${encodeURIComponent(person.username)}`} className="shrink-0 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white">
                        View profile
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
                <p className="text-sm text-slate-500">
                  Showing {people.length.toLocaleString()}
                  {hasMore && total != null ? ` of ${total.toLocaleString()}` : ""}
                </p>
                {hasMore && (
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    disabled={loadingMore}
                    className="rounded-xl border border-blue-400/25 bg-blue-500/10 px-4 py-2 text-sm font-semibold text-blue-100 transition hover:bg-blue-500/20 disabled:cursor-wait disabled:opacity-60"
                  >
                    {loadingMore ? "Loading..." : "Load more"}
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
