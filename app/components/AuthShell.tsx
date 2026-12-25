import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#0b0f17] text-slate-100">
      <div className="relative mx-auto flex min-h-screen w-full max-w-[1600px]">
        <aside className="relative hidden w-[48%] max-w-[760px] shrink-0 overflow-hidden border-r border-white/[0.08] bg-[#101724] lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "linear-gradient(155deg, rgba(30, 58, 138, 0.16) 0%, rgba(16, 23, 36, 0) 42%), linear-gradient(180deg, #111b2c 0%, #0d1420 100%)",
            }}
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-px bg-white/[0.06]" />

          <Link
            href="/"
            className="relative z-10 inline-flex items-center gap-3 self-start rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg bg-white p-1.5 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.8)] ring-1 ring-white/20">
              <Image src="/readit-logo-v2.png" alt="" width={32} height={32} className="h-full w-full object-contain" />
            </span>
            <span className="flex flex-col">
              <span className="text-lg font-semibold tracking-tight text-white">ReadIt</span>
              <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">
                Reading &amp; publishing
              </span>
            </span>
          </Link>

          <div className="relative z-10 my-10 max-w-xl">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-px w-8 bg-blue-400/60" />
              <span className="text-[10px] font-semibold uppercase tracking-[0.24em] text-slate-400">
                The ReadIt platform
              </span>
            </div>
            <h2 className="mt-6 font-serif text-[2.5rem] font-semibold leading-[1.12] tracking-tight text-white xl:text-[3.25rem]">
              A focused home for reading and publishing.
            </h2>
            <p className="mt-5 max-w-lg text-[15px] leading-7 text-slate-300">
              Browse community-published books, build your personal library, and submit manuscripts through a clear
              validation and final-review process.
            </p>

            <div className="mt-12 border-t border-white/[0.09]">
              {[
                {
                  number: "01",
                  title: "Catalog",
                  detail: "Reader-published works and curated external editions.",
                },
                {
                  number: "02",
                  title: "Library",
                  detail: "Shelves, reading progress, notes, and reviews in one place.",
                },
                {
                  number: "03",
                  title: "Publish",
                  detail: "Format, review, and release your own manuscript.",
                },
              ].map((item) => (
                <div
                  key={item.number}
                  className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-3 border-b border-white/[0.09] py-4"
                >
                  <span className="pt-0.5 text-[11px] font-semibold tracking-[0.12em] text-blue-300/80">
                    {item.number}
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-slate-400">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between border-t border-white/[0.08] pt-5 text-[10px] font-medium uppercase tracking-[0.2em] text-slate-500">
            <span>ReadIt Editions</span>
            <span>Independent publishing</span>
          </div>
        </aside>

        <section className="flex min-h-screen flex-1 items-center justify-center px-4 py-10 sm:px-8 lg:px-12">
          <div className="w-full max-w-[29rem]">
            <div className="mb-8 flex items-center justify-between lg:hidden">
              <Link
                href="/"
                className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-md bg-white p-1">
                  <Image src="/readit-logo-v2.png" alt="" width={24} height={24} className="h-full w-full object-contain" />
                </span>
                <span className="text-lg font-semibold tracking-tight text-white">ReadIt</span>
              </Link>
              <Link href="/fyp" className="text-xs font-semibold text-slate-400 transition hover:text-white">
                Back to home
              </Link>
            </div>

            {children}
          </div>
        </section>
      </div>
    </main>
  );
}
