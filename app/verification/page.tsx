import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_LINKS } from "../lib/legalLinks";

export const metadata: Metadata = {
  title: "Verification badge · ReadIt",
  description: "What the ReadIt verified badge means, how it is awarded, and what it does not prove.",
};

const criteria = [
  "The account is active and in good standing.",
  "The account has a clear public presence, such as published works, a recognized organization, a public figure, or a meaningful community role.",
  "An administrator has reviewed available public evidence and believes the account is operated by the person or organization it represents.",
  "There is no unresolved impersonation, fraud, or serious content-policy concern on the account.",
];

const workflow = [
  "An administrator reviews the account from Admin → Users in the ReadIt dashboard.",
  "The administrator records the reason for the decision in the moderation notes or internal records.",
  "The administrator uses the Verify control to award the badge. The account owner receives a notification.",
  "Reports of impersonation or misuse are reviewed again, and the badge can be removed at any time.",
];

export default function VerificationPage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 py-10 text-slate-100 sm:px-8">
      <header className="overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#0d2240]/95 via-[#0b1b32]/95 to-[#091729]/90 p-6 shadow-[0_30px_80px_-40px_rgba(2,8,23,0.95)] sm:p-8">
        <span className="inline-flex items-center gap-2 rounded-full border border-sky-400/20 bg-sky-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-sky-200">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 via-blue-500 to-blue-700">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12.5 4.4 4.4L19 7" />
            </svg>
          </span>
          Trust and safety
        </span>
        <h1 className="mt-4 text-3xl font-black tracking-tight text-white sm:text-4xl">The blue verification badge</h1>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-300">
          On ReadIt, the blue badge is a <strong className="font-semibold text-white">platform designation</strong>.
          It means ReadIt has manually recognized an account. It is not legal proof of identity, ownership,
          authorship, or rights to any book.
        </p>
      </header>

      <section className="mt-5 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)] backdrop-blur sm:p-8">
        <h2 className="text-lg font-black tracking-tight text-white">What it means</h2>
        <ul className="mt-4 grid gap-3 text-sm leading-6 text-slate-300">
          {criteria.map((item) => (
            <li key={item} className="flex gap-3">
              <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <h2 className="mt-8 text-lg font-black tracking-tight text-white">What it does not mean</h2>
        <p className="mt-3 text-sm leading-7 text-slate-300">
          The badge does not confirm a legal identity, guarantee the accuracy of a profile, prove that an
          account owns the rights to an uploaded book, or endorse an account&apos;s opinions. ReadIt
          administrators cannot independently verify every claim without external evidence, and the badge
          should never be treated as an official ID document.
        </p>

        <h2 className="mt-8 text-lg font-black tracking-tight text-white">How the badge is awarded</h2>
        <ol className="mt-4 grid gap-3 text-sm leading-6 text-slate-300">
          {workflow.map((item, index) => (
            <li key={item} className="flex gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-xs font-bold text-slate-200">
                {index + 1}
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ol>

        <div className="mt-8 rounded-2xl border border-amber-400/20 bg-amber-400/[0.07] p-4 text-sm leading-6 text-amber-100/90">
          If you believe an account is impersonating someone, use the report control on the account or book
          page. Do not rely on the badge alone when deciding whether to trust an account.
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href={LEGAL_LINKS.terms}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
          >
            Terms &amp; Conditions
          </Link>
          <Link
            href={LEGAL_LINKS.contentPolicy}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white"
          >
            Content Policy
          </Link>
        </div>
      </section>
    </main>
  );
}
