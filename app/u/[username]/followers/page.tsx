"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import ProfileFollowList from "../../../components/ProfileFollowList";

function FollowersContent() {
  const params = useParams<{ username: string }>();
  return <ProfileFollowList username={params.username} type="followers" />;
}

export default function FollowersPage() {
  return (
    <Suspense fallback={<main className="mx-auto min-h-screen max-w-3xl px-4 py-8 text-slate-100 sm:px-6"><p className="text-sm text-slate-400">Loading followers...</p></main>}>
      <FollowersContent />
    </Suspense>
  );
}
