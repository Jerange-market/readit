"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../supabase";

type HeaderProfile = {
  display_name: string | null;
  avatar_url: string | null;
  role: string | null;
};

export default function Navigation() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<HeaderProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const currentUserId = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadProfile = async (userId: string) => {
      const { data, error } = await supabase
        .from("profiles")
        .select("display_name, avatar_url")
        .eq("user_id", userId)
        .maybeSingle();

      if (!active || currentUserId.current !== userId) return;
      if (error) {
        console.error("Could not load navigation profile:", error.message);
        return;
      }
      setProfile(data ? {
        display_name: data.display_name ?? null,
        avatar_url: data.avatar_url ?? null,
        role: null,
      } : null);
      const { data: isModerator, error: roleError } = await supabase.rpc("is_readit_moderator");
      if (!active || currentUserId.current !== userId) return;
      if (roleError) {
        console.error("Could not check navigation moderator access:", roleError.message);
        return;
      }
      if (isModerator) {
        setProfile((current) => current ? { ...current, role: "moderator" } : current);
      }
    };

    const applySession = (sessionUser: User | null) => {
      currentUserId.current = sessionUser?.id ?? null;
      setUser(sessionUser);
      setProfile(null);
      setAuthReady(true);
      if (sessionUser) {
        window.setTimeout(() => void loadProfile(sessionUser.id), 0);
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      applySession(session?.user ?? null);
    });

    const refreshProfile = () => {
      if (currentUserId.current) void loadProfile(currentUserId.current);
    };
    window.addEventListener("readit-profile-updated", refreshProfile);

    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener("readit-profile-updated", refreshProfile);
    };
  }, []);

  const profileName = profile?.display_name || user?.user_metadata?.display_name || user?.email || "Reader";
  const initial = profileName.trim().charAt(0).toUpperCase() || "?";

  return (
    <nav className="sticky top-0 z-50 flex items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:px-6">
      <Link href="/" aria-label="ReadIt home" className="flex shrink-0 items-center">
        <Image src="/readit-logo.png" alt="ReadIt" width={60} height={52} priority className="h-9 w-auto sm:h-10" />
      </Link>

      <div className="flex items-center gap-1.5 font-medium text-slate-600 sm:gap-2">
        <Link
          href="/search"
          aria-label="Search"
          title="Search"
          className="mr-1 inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-orange-50 hover:text-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="10.8" cy="10.8" r="6.8" />
            <path d="m16 16 4.2 4.2" />
          </svg>
        </Link>
        <Link href="/entertainment" className="hidden rounded-lg px-2 py-2 text-xs transition hover:bg-slate-50 hover:text-orange-700 sm:inline-flex sm:px-3 sm:text-sm">Entertainment</Link>
        <Link href="/education" className="hidden rounded-lg px-2 py-2 text-xs transition hover:bg-slate-50 hover:text-orange-700 sm:inline-flex sm:px-3 sm:text-sm">Education</Link>
        <Link href="/novels" className="hidden rounded-lg px-2 py-2 text-xs transition hover:bg-slate-50 hover:text-orange-700 sm:inline-flex sm:px-3 sm:text-sm">Novels</Link>
        {(profile?.role === "admin" || profile?.role === "moderator") && (
          <Link href="/admin/uploads" className="hidden rounded-lg px-2 py-2 text-xs transition hover:bg-slate-50 hover:text-orange-700 md:inline-flex md:px-3 md:text-sm">Moderation</Link>
        )}

        <div className="mx-1 h-6 w-px bg-slate-200 sm:mx-2" />

        {!authReady ? (
          <div className="h-9 w-20" aria-hidden="true" />
        ) : user ? (
          <Link
            href="/me"
            aria-label="Your profile"
            title="Your profile"
            className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-orange-50 font-bold text-orange-800 ring-1 ring-orange-100 transition hover:ring-orange-300"
          >
            <span>{initial}</span>
            {profile?.avatar_url && (
              <img
                key={profile.avatar_url}
                src={profile.avatar_url}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 h-full w-full object-cover"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
            )}
          </Link>
        ) : (
          <>
            <Link href="/login" className="rounded-lg px-2 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-orange-700 sm:px-3 sm:text-sm">
              Log in
            </Link>
            <Link href="/signup" className="rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-orange-700 sm:px-4 sm:text-sm">
              Sign up
            </Link>
          </>
        )}
      </div>
    </nav>
  );
}
