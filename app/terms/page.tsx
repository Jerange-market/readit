import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 py-10 text-slate-100 sm:px-8">
      <article className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur sm:p-10">
      <h1 className="text-3xl font-bold tracking-tight text-white">ReadIt Terms of Use</h1>
      <p className="mt-2 text-sm text-slate-400">Version: December 12, 2026 (revision 2)</p>
      <div className="mt-6 space-y-4 leading-7 text-slate-300">
        <p>
          Use ReadIt lawfully and do not interfere with other readers, accounts,
          or the service. You are responsible for content you submit and must
          have the rights needed to share it.
        </p>
        <p>
          Book submissions are reviewed before publication. ReadIt may reject or
          remove content that appears unauthorized, unsafe, or inconsistent with
          these terms. Reviews and profile information should not contain
          personal information about someone else without permission.
        </p>
        <p>
          Readers may report book concerns or submit a copyright claim for
          moderator review. Submitted books remain private and quarantined until
          they pass a trusted malware scan; ReadIt may withhold publication while
          safety or rights concerns are reviewed.
        </p>
        <p>
          These terms summarize current app behavior and are not legal advice.
          The ReadIt operator should obtain legal review and add applicable
          service, dispute, and contact details before public launch.
        </p>
      </div>
      <Link href="/upload-agreement" className="mt-8 inline-block font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
        Read the Upload Agreement
      </Link>
      </article>
    </main>
  );
}
