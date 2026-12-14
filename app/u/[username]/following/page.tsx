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
    <Suspense fallback={<main className="p-8 text-slate-600">Loading following...</main>}>
      <FollowingContent />
    </Suspense>
  );
}
