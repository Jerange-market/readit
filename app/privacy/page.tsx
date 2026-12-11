import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-10 sm:px-8">
      <h1 className="text-3xl font-bold">ReadIt Privacy Notice</h1>
      <div className="mt-6 space-y-4 leading-7 text-slate-700">
        <p>
          ReadIt uses Supabase to manage accounts and store profile details,
          reading progress, reviews, and           book submissions. Submitted book files are stored in a private bucket
          for moderation. The current version retains the original text file
          after a decision and keeps it private. Submitted covers remain private
          until approval, then the approved cover is publicly displayed with the
          book.
        </p>
        <p>
          Public profiles, published books, and their reviews may be visible to
          other visitors. Reading progress and pending submissions are associated
          with the account that created them and are not intended to be public.
        </p>
        <p>
          Do not include private or sensitive personal information in a profile,
          review, or book submission. The ReadIt operator should update this
          notice with actual retention, deletion, contact, and jurisdiction
          details before offering the service publicly.
        </p>
        <p>
          This notice describes the current app implementation and is not legal
          advice.
        </p>
      </div>
      <Link href="/terms" className="mt-8 inline-block font-semibold text-blue-700 hover:underline">
        Read the terms of use
      </Link>
    </main>
  );
}
