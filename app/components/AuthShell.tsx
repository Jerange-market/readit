"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { usePlatform } from "./platform/PlatformProvider";
import { PLATFORM_META } from "../lib/platform";

const HERO_FEATURES = [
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
];

function AuthBrand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className={`auth-brand${compact ? " is-compact" : ""}`}>
      <span className="auth-brand-mark">
        <Image src="/readit-logo-v2.png" alt="" width={36} height={36} className="h-full w-full object-contain" />
      </span>
      <span className="auth-brand-copy">
        <span className="auth-brand-name">Read<span>It</span></span>
        {!compact && <span className="auth-brand-tag">Reading &amp; publishing</span>}
      </span>
    </Link>
  );
}

function DesktopHero() {
  return (
    <aside className="auth-hero">
      <div className="auth-hero-glow" aria-hidden="true" />
      <AuthBrand />
      <div className="auth-hero-copy">
        <div className="auth-hero-eyebrow">
          <span aria-hidden="true" />
          The ReadIt platform
        </div>
        <h2>A focused home for reading and publishing.</h2>
        <p>
          Browse community-published books, build your personal library, and submit manuscripts through a clear
          validation and final-review process.
        </p>
        <div className="auth-hero-features">
          {HERO_FEATURES.map((item) => (
            <div key={item.number} className="auth-hero-feature">
              <span>{item.number}</span>
              <div>
                <h3>{item.title}</h3>
                <p>{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="auth-hero-foot">
        <span>ReadIt Editions</span>
        <span>Independent publishing</span>
      </div>
    </aside>
  );
}

function MobileHero({ platformLabel }: { platformLabel: string }) {
  return (
    <div className="auth-mobile-hero">
      <AuthBrand />
      <p className="auth-mobile-kicker">{platformLabel} edition</p>
      <h2>A focused home for reading and publishing.</h2>
      <p className="auth-mobile-sub">Read community stories, keep your library in sync, and publish your own books.</p>
    </div>
  );
}

export default function AuthShell({ children }: { children: ReactNode }) {
  const { platform } = usePlatform();
  const platformLabel = PLATFORM_META[platform].label;

  if (platform === "android" || platform === "ios") {
    return (
      <main className={`auth-shell auth-${platform}`}>
        <div className="auth-mobile-backdrop" aria-hidden="true" />
        <MobileHero platformLabel={platformLabel} />
        <section className="auth-mobile-panel">
          <div className="auth-form-slot">{children}</div>
        </section>
        <p className="auth-mobile-foot">
          ReadIt for {platform === "ios" ? "iOS · iPhone & iPad" : "Android · Material 3"}
        </p>
      </main>
    );
  }

  if (platform === "macos") {
    return (
      <main className="auth-shell auth-macos">
        <div className="auth-macos-backdrop" aria-hidden="true" />
        <section className="auth-mac-window">
          <div className="auth-mac-side">
            <AuthBrand />
            <div className="auth-mac-editorial">
              <span className="auth-hero-eyebrow">The ReadIt platform</span>
              <h2>A quiet library for readers and writers.</h2>
              <p>Discover books, keep your shelves and progress in sync, and release your own work.</p>
            </div>
            <div className="auth-mac-preview" aria-hidden="true">
              <div className="auth-mac-preview-cover">R</div>
              <div>
                <strong>ReadIt Library</strong>
                <span>Shelves, notes, reviews and progress</span>
              </div>
            </div>
            <div className="auth-hero-foot">
              <span>ReadIt Editions</span>
              <span>macOS</span>
            </div>
          </div>
          <div className="auth-mac-pane">
            <div className="auth-form-slot">{children}</div>
          </div>
        </section>
      </main>
    );
  }

  // Windows, Linux and the web fallback share the split foundation, while
  // platform.css gives each its own chrome, surfaces, radii and typography.
  return (
    <main className={`auth-shell auth-${platform} auth-split`}>
      <div className="auth-split-inner">
        <DesktopHero />
        <section className="auth-form-pane">
          <div className="auth-mobile-brand-row">
            <AuthBrand compact />
            <Link href="/fyp">Back to home</Link>
          </div>
          <div className="auth-form-slot">{children}</div>
          <p className="auth-pane-foot">ReadIt for {platformLabel}</p>
        </section>
      </div>
    </main>
  );
}
