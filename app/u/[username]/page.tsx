"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import ProfileView from "../../components/ProfileView";

function PublicProfileContent() {
  const params = useParams<{ username: string }>();
  return <ProfileView username={params.username} />;
}

export default function PublicProfilePage() {
  return (
    <Suspense fallback={<main className="mx-auto min-h-screen max-w-4xl p-8">Loading profile...</main>}>
      <PublicProfileContent />
    </Suspense>
  );
}
