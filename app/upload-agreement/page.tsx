import Link from "next/link";

export default function UploadAgreementPage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 py-10 text-slate-100 sm:px-8">
      <article className="rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur sm:p-10">
      <h1 className="text-3xl font-bold tracking-tight text-white">ReadIt Upload Agreement</h1>
      <p className="mt-2 text-sm text-slate-400">Version readit-upload-v2</p>
      <div className="mt-6 space-y-4 leading-7 text-slate-300">
        <p>
          Only submit a book that you created or are authorized to distribute. You
          remain responsible for the content and for having the necessary rights.
        </p>
        <p>
          By submitting a book, you give ReadIt permission to store it privately
          while it is quarantined and reviewed and, if it passes a trusted
          malware scan and is approved, to display and provide it for reading on
          ReadIt. Approval is not automatic. A moderator may reject a
          submission, and a rejected book will not be published.
        </p>
        <p>
          Do not submit confidential, unlawful, or harmful material. ReadIt may
          remove a published submission if there is a rights concern or policy
          violation. This agreement does not transfer ownership of your work.
        </p>
        <p>
          This is a plain-language product notice and is not legal advice. The
          ReadIt operator should have this agreement and the related policies
          reviewed for the locations where the service is offered.
        </p>
      </div>
      <Link href="/upload" className="mt-8 inline-block font-semibold text-blue-300 transition hover:text-blue-200 hover:underline">
        Return to book submission
      </Link>
      </article>
    </main>
  );
}
