import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#060f1e] text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 55% 55% at 8% 10%, rgba(37, 99, 235, 0.28), transparent 65%), radial-gradient(ellipse 45% 45% at 95% 88%, rgba(14, 165, 233, 0.16), transparent 68%)",
        }}
      />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[1600px]">
        <aside className="relative hidden w-[48%] max-w-[760px] shrink-0 overflow-hidden border-r border-white/[0.07] bg-[#071426]/80 lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "radial-gradient(circle at 12% 8%, rgba(59, 130, 246, 0.35), transparent 36%), radial-gradient(circle at 88% 78%, rgba(6, 182, 212, 0.16), transparent 34%), linear-gradient(160deg, rgba(7, 20, 38, 0.9), rgba(5, 13, 27, 0.98))",
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.22]"
            style={{
              backgroundImage:
                "linear-gradient(rgba(148, 163, 184, 0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.18) 1px, transparent 1px)",
              backgroundSize: "52px 52px",
              maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.75), transparent 88%)",
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-blue-600/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 bottom-12 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl"
          />

          <Link
            href="/"
            className="relative z-10 inline-flex items-center gap-3 self-start rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <span className="text-2xl font-black tracking-tight text-white">
              Read<span className="text-blue-400">It</span>
            </span>
          </Link>

          <div className="relative z-10 my-10">
            <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-200">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.9)]" />
              Read · Discover · Belong
            </span>
            <h2 className="mt-5 max-w-lg text-4xl font-black leading-[1.08] tracking-tight text-white xl:text-5xl">
              Find your next{" "}
              <span className="bg-gradient-to-r from-blue-400 via-sky-300 to-cyan-300 bg-clip-text text-transparent">
                favorite story.
              </span>
            </h2>
            <p className="mt-4 max-w-md text-base leading-7 text-slate-300">
              A calm, modern home for discovering books, sharing your own work, and building a library that feels like yours.
            </p>

            <div className="relative mt-10 h-64 max-w-lg" aria-hidden="true">
              <div className="absolute left-1/2 top-1/2 h-52 w-52 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-500/25 blur-3xl" />

              <div className="absolute left-2 top-8 h-44 w-32 -rotate-12 rounded-2xl border border-white/10 bg-gradient-to-br from-indigo-600/80 via-blue-700/80 to-slate-950 p-4 shadow-[0_28px_60px_-22px_rgba(0,0,0,0.85)]">
                <div className="h-1.5 w-8 rounded-full bg-white/35" />
                <div className="mt-3 h-1 w-14 rounded-full bg-white/20" />
                <div className="mt-auto pt-20">
                  <div className="h-1 w-16 rounded-full bg-white/30" />
                  <div className="mt-2 h-1 w-10 rounded-full bg-white/20" />
                </div>
              </div>

              <div className="absolute right-3 top-2 h-48 w-36 rotate-12 rounded-2xl border border-white/10 bg-gradient-to-br from-cyan-500/70 via-sky-700/80 to-slate-950 p-4 shadow-[0_28px_60px_-22px_rgba(0,0,0,0.85)]">
                <div className="h-1.5 w-9 rounded-full bg-white/35" />
                <div className="mt-3 h-1 w-16 rounded-full bg-white/20" />
                <div className="pt-24">
                  <div className="h-1 w-14 rounded-full bg-white/30" />
                  <div className="mt-2 h-1 w-9 rounded-full bg-white/20" />
                </div>
              </div>

              <div className="absolute left-1/2 top-1/2 w-64 -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/15 bg-[#0c1e39]/95 p-4 shadow-[0_32px_70px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-cyan-400 text-white shadow-[0_12px_30px_-12px_rgba(59,130,246,0.9)]">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
                      <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
                    </svg>
                  </span>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-blue-300">Now reading</p>
                    <p className="text-sm font-semibold text-white">The Midnight Library</p>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div className="h-full w-[68%] rounded-full bg-gradient-to-r from-blue-400 to-cyan-300" />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>68% complete</span>
                    <span>Chapter 12</span>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.035] px-3 py-2">
                  <span className="flex items-center gap-2 text-xs text-slate-300">
                    <svg viewBox="0 0 24 24" className="h-4 w-4 text-blue-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 3v18M5 8h14M5 16h14" />
                    </svg>
                    Read aloud ready
                  </span>
                  <span className="flex gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-400/70" />
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-400/40" />
                  </span>
                </div>
              </div>

              <div className="absolute bottom-1 left-12 flex items-center gap-2 rounded-full border border-white/10 bg-[#0c1e39]/90 px-3 py-1.5 text-[11px] font-semibold text-slate-200 shadow-xl backdrop-blur">
                <span className="text-amber-300">★</span>
                4.9 reader rating
              </div>
              <div className="absolute right-4 bottom-8 flex items-center gap-2 rounded-full border border-white/10 bg-[#0c1e39]/90 px-3 py-1.5 text-[11px] font-semibold text-slate-200 shadow-xl backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Community picks
              </div>
            </div>
          </div>

          <figure className="relative z-10 rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur">
            <div className="flex gap-1 text-amber-300" aria-hidden="true">
              <span>★</span>
              <span>★</span>
              <span>★</span>
              <span>★</span>
              <span>★</span>
            </div>
            <blockquote className="mt-3 text-sm leading-6 text-slate-200">
              “A calmer place to read, write, and discover stories that stay with you.”
            </blockquote>
            <figcaption className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
              The ReadIt community
            </figcaption>
          </figure>
        </aside>

        <section className="flex min-h-screen flex-1 items-center justify-center px-4 py-10 sm:px-8 lg:px-12">
          <div className="w-full max-w-[29rem]">
            <div className="mb-8 flex items-center justify-between lg:hidden">
              <Link
                href="/"
                className="inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <span className="text-xl font-black tracking-tight text-white">
                  Read<span className="text-blue-400">It</span>
                </span>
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
