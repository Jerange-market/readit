import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 py-10 text-slate-100 sm:px-8">
      <article className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur sm:p-10">
      <h1 className="text-3xl font-bold tracking-tight text-white">ReadIt Privacy Notice</h1>
      <p className="mt-2 text-sm text-slate-400">Version: December 12, 2026 (revision 2)</p>
      <div className="mt-6 space-y-4 leading-7 text-slate-300">
        <p>
          ReadIt uses Supabase to manage accounts and store profile details,
          reading progress, reviews, notifications, and book submissions.
          Submitted book files are stored in a private bucket. They remain
          quarantined and cannot be previewed or published until a trusted
          malware scanner is configured and clears the file. The current version
          does not have a scanner configured. Submitted covers remain private
          until approval, then the approved cover is publicly displayed with the
          book.
        </p>
        <p>
          Public profiles, published books, and their reviews may be visible to
          other visitors. Reading progress and pending submissions are associated
          with the account that created them and are not intended to be public.
        </p>
        <p>
          Book reports and copyright claims are stored privately for the person
          who submitted them and ReadIt moderators. A copyright claim includes
          the claimant name, contact email, rights description, and electronic
          signature supplied in the form. Moderator decisions are recorded and
          may withdraw a book from public reading.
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
      <Link href="/terms" className="mt-8 inline-block font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
        Read the terms of use
      </Link>
      </article>
    </main>
  );
}
