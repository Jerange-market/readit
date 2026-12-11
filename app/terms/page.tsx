import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-10 sm:px-8">
      <h1 className="text-3xl font-bold">ReadIt Terms of Use</h1>
      <div className="mt-6 space-y-4 leading-7 text-slate-700">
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
          These terms summarize current app behavior and are not legal advice.
          The ReadIt operator should obtain legal review and add applicable
          service, dispute, and contact details before public launch.
        </p>
      </div>
      <Link href="/upload-agreement" className="mt-8 inline-block font-semibold text-blue-700 hover:underline">
        Read the Upload Agreement
      </Link>
    </main>
  );
}
