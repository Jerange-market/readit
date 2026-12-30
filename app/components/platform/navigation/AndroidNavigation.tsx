"use client";

import Image from "next/image";
import Link from "next/link";
import PlatformIcon from "../PlatformIcon";
import BrandMark from "../BrandMark";
import NotificationBell from "../../NotificationBell";
import VerifiedBadge from "../../VerifiedBadge";
import { buildNavigationModel, mobileTabs, type NavItem } from "../navigationData";
import type { ReaditNavigationState } from "../useReaditNavigation";

type AndroidNavigationProps = {
  state: ReaditNavigationState;
};

function routeTitle(pathname: string) {
  if (pathname === "/fyp" || pathname === "/") return "Discover";
  if (pathname.startsWith("/search")) return "Catalog";
  if (pathname.startsWith("/me")) return "My Library";
  if (pathname.startsWith("/studio")) return "Writing Studio";
  if (pathname.startsWith("/upload")) return "Publish";
  if (pathname.startsWith("/dashboard")) return "Author dashboard";
  if (pathname.startsWith("/settings")) return "Settings";
  if (pathname.startsWith("/admin")) return "Moderation";
  if (pathname.startsWith("/notifications")) return "Notifications";
  if (pathname.startsWith("/u/")) return "Profile";
  if (pathname.startsWith("/works/")) return "Book";
  return "ReadIt";
}

function AndroidDrawerItem({
  item,
  state,
  onNavigate,
}: {
  item: NavItem;
  state: ReaditNavigationState;
  onNavigate: () => void;
}) {
  const active = state.isActive(item.href);
  const isExternal = item.href.startsWith("http");
  const className = `android-drawer-item${active ? " is-active" : ""}${item.accent ? " is-accent" : ""}`;
  const content = (
    <>
      <span className="android-drawer-icon">
        <PlatformIcon name={item.icon} platform="android" className="h-5 w-5" filled={active} />
      </span>
      <span className="android-drawer-label">
        <span>{item.label}</span>
        {item.description && <small>{item.description}</small>}
      </span>
      {typeof item.badge === "number" && item.badge > 0 && (
        <span className="android-badge">{item.badge > 99 ? "99+" : item.badge}</span>
      )}
    </>
  );
  if (isExternal) {
    return (
      <a href={item.href} target="_blank" rel="noopener noreferrer" onClick={onNavigate} className={className}>
        {content}
      </a>
    );
  }
  return (
    <Link href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined} className={className}>
      {content}
    </Link>
  );
}

export default function AndroidNavigation({ state }: AndroidNavigationProps) {
  const model = buildNavigationModel(state);
  const tabs = mobileTabs(model, state);
  const { pathname, user, profile, profileName, initial, profileHref, accountReady } = state;

  return (
    <>
      <header className="android-appbar">
        <div className="android-appbar-inner">
          <button
            type="button"
            className="android-icon-button"
            onClick={state.toggleMenu}
            aria-label="Open navigation menu"
            aria-expanded={state.menuOpen}
            aria-controls="readit-android-drawer"
          >
            <PlatformIcon name="menu" platform="android" className="h-6 w-6" />
          </button>
          <BrandMark compact onClick={state.closeMenu} className="android-appbar-brand" />
          <span className="android-appbar-divider" aria-hidden="true" />
          <span className="android-appbar-title">{routeTitle(pathname)}</span>
          <div className="android-appbar-actions">
            <Link href="/search" className="android-icon-button" aria-label="Search catalog" title="Search">
              <PlatformIcon name="search" platform="android" className="h-[22px] w-[22px]" />
            </Link>
            {accountReady && (
              <>
                <NotificationBell key={user!.id} userId={user!.id} />
                <Link href={profileHref} className="android-avatar" aria-label={`Open ${profileName}'s profile`}>
                  {profile?.avatar_url ? (
                    <Image src={profile.avatar_url} alt="" fill unoptimized sizes="36px" className="object-cover" />
                  ) : (
                    <span>{initial}</span>
                  )}
                </Link>
              </>
            )}
            {!accountReady && (
              <Link href="/login" className="android-text-button">
                Log in
              </Link>
            )}
          </div>
        </div>
      </header>

      <aside className="android-rail" aria-label="Primary navigation">
        <div className="android-rail-scroll">
          {tabs.map((item) => {
            const active = state.isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`android-rail-item${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                <span className="android-rail-indicator">
                  <PlatformIcon name={item.icon} platform="android" className="h-6 w-6" filled={active} />
                </span>
                <span>{item.shortLabel ?? item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            className={`android-rail-item${state.menuOpen ? " is-active" : ""}`}
            onClick={state.toggleMenu}
            aria-expanded={state.menuOpen}
          >
            <span className="android-rail-indicator">
              <PlatformIcon name="more" platform="android" className="h-6 w-6" />
            </span>
            <span>More</span>
          </button>
        </div>
        {accountReady && (
          <Link href="/upload" className="android-rail-fab" aria-label="Publish a book" title="Publish a book">
            <PlatformIcon name="upload" platform="android" className="h-6 w-6" />
          </Link>
        )}
      </aside>

      {accountReady && pathname !== "/upload" && (
        <Link href="/studio" className="android-fab" aria-label="Open Writing Studio">
          <PlatformIcon name="studio" platform="android" className="h-5 w-5" />
          <span>Write</span>
        </Link>
      )}

      <nav className="android-bottom-nav" aria-label="Primary navigation">
        {tabs.map((item) => {
          const active = state.isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`android-bottom-item${active ? " is-active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <span className="android-bottom-pill">
                <PlatformIcon name={item.icon} platform="android" className="h-[22px] w-[22px]" filled={active} />
              </span>
              <span>{item.shortLabel ?? item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`android-bottom-item${state.menuOpen ? " is-active" : ""}`}
          onClick={state.toggleMenu}
          aria-expanded={state.menuOpen}
        >
          <span className="android-bottom-pill">
            <PlatformIcon name="more" platform="android" className="h-[22px] w-[22px]" />
          </span>
          <span>More</span>
        </button>
      </nav>

      {state.menuOpen && (
        <div className="platform-drawer-layer android-drawer-layer">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="platform-scrim"
            onClick={state.closeMenu}
          />
          <aside
            id="readit-android-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="android-drawer"
          >
            <div className="android-drawer-head">
              <BrandMark onClick={state.closeMenu} subtitle="Reading & publishing" />
              <button type="button" className="android-icon-button" onClick={state.closeMenu} aria-label="Close navigation menu">
                <PlatformIcon name="close" platform="android" className="h-5 w-5" />
              </button>
            </div>

            {accountReady && (
              <Link href={profileHref} onClick={state.closeMenu} className="android-drawer-profile">
                <span className="android-drawer-avatar">
                  {profile?.avatar_url ? (
                    <Image src={profile.avatar_url} alt="" fill unoptimized sizes="48px" className="object-cover" />
                  ) : (
                    <span>{initial}</span>
                  )}
                </span>
                <span className="min-w-0">
                  <strong>
                    {profileName}
                    {profile?.is_verified && <VerifiedBadge className="h-4 w-4" />}
                  </strong>
                  {state.profileUsername && <small>@{state.profileUsername}</small>}
                </span>
                <PlatformIcon name="chevron-right" platform="android" className="ml-auto h-5 w-5" />
              </Link>
            )}

            <div className="android-drawer-scroll">
              {model.moreGroups.map((group) => (
                <section key={group.id} className="android-drawer-section">
                  <h2>{group.label}</h2>
                  <div className="space-y-0.5">
                    {group.items.map((item) => (
                      <AndroidDrawerItem key={`${group.id}-${item.href}`} item={item} state={state} onNavigate={state.closeMenu} />
                    ))}
                  </div>
                </section>
              ))}

              <section className="android-drawer-section">
                <h2>Support and legal</h2>
                {model.legalItems.map((item) => (
                  <AndroidDrawerItem key={item.href} item={item} state={state} onNavigate={state.closeMenu} />
                ))}
              </section>

              {user && (
                <button
                  type="button"
                  onClick={() => void state.signOut()}
                  className="android-drawer-item android-drawer-signout"
                >
                  <span className="android-drawer-icon">
                    <PlatformIcon name="logout" platform="android" className="h-5 w-5" />
                  </span>
                  <span className="android-drawer-label"><span>Log out</span></span>
                </button>
              )}

              <div className="android-drawer-build">
                <span>ReadIt for Android</span>
                <span className="android-drawer-build-pill">Material 3 experience</span>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
