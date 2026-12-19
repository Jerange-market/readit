"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import ProfileFollowList from "../../../components/ProfileFollowList";

function FollowingContent() {
  const params = useParams<{ username: string }>();
  return <ProfileFollowList username={params.username} type="following" />;
}

export default function FollowingPage() {
  return (
    <Suspense fallback={<main className="mx-auto min-h-screen max-w-3xl px-4 py-8 text-slate-100 sm:px-6"><p className="text-sm text-slate-400">Loading following...</p></main>}>
      <FollowingContent />
    </Suspense>
  );
}
