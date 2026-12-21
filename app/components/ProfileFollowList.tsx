"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import VerifiedBadge from "./VerifiedBadge";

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

export default function ProfileFollowList({ username, type }: FollowListProps) {
  const [owner, setOwner] = useState<{ username: string; display_name: string | null; is_verified: boolean } | null>(null);
  const [people, setPeople] = useState<FollowListProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const loadFollowList = async () => {
      setLoading(true);
      setError("");

      const { data: ownerData, error: ownerError } = await supabase
        .from("profiles").select("user_id, username, display_name, is_verified")
        .eq("username", username).maybeSingle();
      if (!active) return;
      if (ownerError) {
        setError(ownerError.message);
        setLoading(false);
        return;
      }
      if (!ownerData) {
        setError("This profile is unavailable.");
        setLoading(false);
        return;
      }

      setOwner({
        username: ownerData.username,
        display_name: ownerData.display_name,
        is_verified: Boolean(ownerData.is_verified),
      });
      let userIds: string[];
      if (type === "followers") {
        const { data: edges, error: edgeError } = await supabase.from("follows")
          .select("follower_id, created_at").eq("following_id", ownerData.user_id)
          .order("created_at", { ascending: false });
        if (!active) return;
        if (edgeError) {
          setError(edgeError.message);
          setLoading(false);
          return;
        }
        userIds = (edges ?? []).map((edge) => edge.follower_id);
      } else {
        const { data: edges, error: edgeError } = await supabase.from("follows")
          .select("following_id, created_at").eq("follower_id", ownerData.user_id)
          .order("created_at", { ascending: false });
        if (!active) return;
        if (edgeError) {
          setError(edgeError.message);
          setLoading(false);
          return;
        }
        userIds = (edges ?? []).map((edge) => edge.following_id);
      }

      if (userIds.length === 0) {
        setPeople([]);
        setLoading(false);
        return;
      }

      const { data: profileData, error: peopleError } = await supabase
        .from("profiles").select("user_id, username, display_name, avatar_url, is_verified")
        .in("user_id", userIds);
      if (!active) return;
      if (peopleError) {
        setError(peopleError.message);
        setLoading(false);
        return;
      }

      const profilesById = new Map((profileData ?? []).map((person) => [person.user_id, person as FollowListProfile]));
      setPeople(userIds.flatMap((id) => {
        const person = profilesById.get(id);
        return person ? [person] : [];
      }));
      setLoading(false);
    };

    void loadFollowList();
    return () => {
      active = false;
    };
  }, [type, username]);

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
          ) : error ? (
            <p role="alert" className="mt-5 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>
          ) : people.length === 0 ? (
            <p className="mt-5 rounded-xl border border-white/[0.08] bg-white/[0.035] p-6 text-center text-sm text-slate-400">
              No public accounts to show here yet.
            </p>
          ) : (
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
          )}
        </section>
      </div>
    </main>
  );
}
