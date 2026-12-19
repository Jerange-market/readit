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
    <Suspense fallback={<main className="mx-auto min-h-screen max-w-4xl px-4 py-10 text-slate-100 sm:px-8"><div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 text-slate-300"><span className="h-5 w-5 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-400" aria-hidden="true" />Loading profile...</div></main>}>
      <PublicProfileContent />
    </Suspense>
  );
}
