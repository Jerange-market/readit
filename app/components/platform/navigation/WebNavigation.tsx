"use client";

import Image from "next/image";
import Link from "next/link";
import PlatformIcon from "../PlatformIcon";
import BrandMark from "../BrandMark";
import NotificationBell from "../../NotificationBell";
import VerifiedBadge from "../../VerifiedBadge";
import { buildNavigationModel, type NavItem } from "../navigationData";
import type { ReaditNavigationState } from "../useReaditNavigation";

type WebNavigationProps = { state: ReaditNavigationState };

function WebLink({ item, state, onClick }: { item: NavItem; state: ReaditNavigationState; onClick?: () => void }) {
  const active = state.isActive(item.href);
  const isExternal = item.href.startsWith("http");
  const className = `web-nav-link${active ? " is-active" : ""}`;
  const content = (
    <>
      <PlatformIcon name={item.icon} platform="web" className="h-[17px] w-[17px]" />
      <span>{item.label}</span>
      {typeof item.badge === "number" && item.badge > 0 && (
        <span className="web-nav-badge">{item.badge > 99 ? "99+" : item.badge}</span>
      )}
    </>
  );
  if (isExternal) {
    return (
      <a href={item.href} target="_blank" rel="noopener noreferrer" className={className} onClick={onClick}>
        {content}
      </a>
    );
  }
  return (
    <Link href={item.href} className={className} onClick={onClick} aria-current={active ? "page" : undefined}>
      {content}
    </Link>
  );
}

export default function WebNavigation({ state }: WebNavigationProps) {
  const model = buildNavigationModel(state);
  const { user, profile, profileName, initial, profileHref, accountReady, pathname } = state;
  const isReader = /^\/works\/[^/]+\/read\/?$/.test(pathname);

  if (isReader) return null;

  return (
    <>
      <header className="web-header">
        <div className="web-header-inner">
          <button
            type="button"
            className="web-header-icon web-mobile-only"
            onClick={state.toggleMenu}
            aria-label="Open navigation menu"
            aria-expanded={state.menuOpen}
          >
            <PlatformIcon name="menu" platform="web" className="h-5 w-5" />
          </button>
          <BrandMark compact onClick={state.closeMenu} />
          <nav className="web-desktop-nav" aria-label="Primary navigation">
            {model.primaryGroups.flatMap((group) => group.items)
              .filter((item, index, list) => list.findIndex((candidate) => candidate.href === item.href) === index)
              .slice(0, 6)
              .map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`web-top-link${state.isActive(item.href) ? " is-active" : ""}`}
                  onClick={state.closeMenu}
                >
                  {item.label}
                </Link>
              ))}
          </nav>
          <div className="web-header-actions">
            <Link href="/search" className="web-header-icon" aria-label="Search">
              <PlatformIcon name="search" platform="web" className="h-[18px] w-[18px]" />
            </Link>
            {accountReady && <NotificationBell key={user!.id} userId={user!.id} />}
            {accountReady && (
              <Link href={profileHref} className="web-avatar" aria-label={`Open ${profileName}'s profile`}>
                {profile?.avatar_url ? (
                  <Image src={profile.avatar_url} alt="" fill unoptimized sizes="34px" className="object-cover" />
                ) : (
                  <span>{initial}</span>
                )}
              </Link>
            )}
            {!accountReady && (
              <Link href="/login" className="web-header-login">
                Log in
              </Link>
            )}
          </div>
        </div>
      </header>

      {state.menuOpen && (
        <div className="platform-drawer-layer web-drawer-layer">
          <button type="button" className="platform-scrim" aria-label="Close navigation menu" onClick={state.closeMenu} />
          <aside className="web-drawer" role="dialog" aria-modal="true" aria-label="Navigation menu">
            <div className="web-drawer-head">
              <BrandMark onClick={state.closeMenu} subtitle="Reading & publishing" />
              <button type="button" className="web-header-icon" onClick={state.closeMenu} aria-label="Close navigation menu">
                <PlatformIcon name="close" platform="web" className="h-5 w-5" />
              </button>
            </div>
            {accountReady && (
              <Link href={profileHref} className="web-drawer-profile" onClick={state.closeMenu}>
                <span className="web-avatar web-avatar-large">
                  {profile?.avatar_url ? (
                    <Image src={profile.avatar_url} alt="" fill unoptimized sizes="42px" className="object-cover" />
                  ) : (
                    <span>{initial}</span>
                  )}
                </span>
                <span>
                  <strong>
                    {profileName}
                    {profile?.is_verified && <VerifiedBadge className="h-4 w-4" />}
                  </strong>
                  {state.profileUsername && <small>@{state.profileUsername}</small>}
                </span>
              </Link>
            )}
            <div className="web-drawer-scroll">
              {model.moreGroups.map((group) => (
                <section key={group.id} className="web-drawer-group">
                  <h2>{group.label}</h2>
                  {group.items.map((item) => (
                    <WebLink key={`${group.id}-${item.href}`} item={item} state={state} onClick={state.closeMenu} />
                  ))}
                </section>
              ))}
              <section className="web-drawer-group">
                <h2>Support and legal</h2>
                {model.legalItems.map((item) => (
                  <WebLink key={item.href} item={item} state={state} onClick={state.closeMenu} />
                ))}
              </section>
              {user && (
                <button type="button" onClick={() => void state.signOut()} className="web-drawer-signout">
                  <PlatformIcon name="logout" platform="web" className="h-4 w-4" />
                  Log out
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
