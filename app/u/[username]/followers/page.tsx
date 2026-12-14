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
    <Suspense fallback={<main className="p-8 text-slate-600">Loading followers...</main>}>
      <FollowersContent />
    </Suspense>
  );
}
