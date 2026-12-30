"use client";

import Image from "next/image";
import Link from "next/link";
import { usePlatform } from "../PlatformProvider";
import PlatformIcon from "../PlatformIcon";
import BrandMark from "../BrandMark";
import NotificationBell from "../../NotificationBell";
import VerifiedBadge from "../../VerifiedBadge";
import { buildNavigationModel, type NavItem } from "../navigationData";
import type { ReaditNavigationState } from "../useReaditNavigation";

type LinuxNavigationProps = { state: ReaditNavigationState };

function pageTitle(pathname: string) {
  if (pathname === "/fyp" || pathname === "/") return "Discover";
  if (pathname.startsWith("/search")) return "Catalog";
  if (pathname.startsWith("/me")) return "My Library";
  if (pathname.startsWith("/studio")) return "Writing Studio";
  if (pathname.startsWith("/upload")) return "Publish a book";
  if (pathname.startsWith("/dashboard")) return "Author dashboard";
  if (pathname.startsWith("/settings")) return "Settings";
  if (pathname.startsWith("/admin")) return "Moderation";
  if (pathname.startsWith("/notifications")) return "Notifications";
  if (pathname.startsWith("/u/")) return "Profile";
  if (pathname.startsWith("/works/")) return "Book";
  return "ReadIt";
}

function LinuxNavItem({ item, state }: { item: NavItem; state: ReaditNavigationState }) {
  const active = state.isActive(item.href);
  const isExternal = item.href.startsWith("http");
  const content = (
    <>
      <span className="linux-nav-icon">
        <PlatformIcon name={item.icon} platform="linux" className="h-[18px] w-[18px]" />
      </span>
      <span className="linux-nav-label">{item.label}</span>
      {typeof item.badge === "number" && item.badge > 0 && (
        <span className="linux-badge">{item.badge > 99 ? "99+" : item.badge}</span>
      )}
    </>
  );
  const className = `linux-nav-item${active ? " is-active" : ""}${item.accent ? " is-accent" : ""}`;
  if (isExternal) {
    return (
      <a href={item.href} target="_blank" rel="noopener noreferrer" className={className} title={item.label} onClick={state.closeMenu}>
        {content}
      </a>
    );
  }
  return (
    <Link href={item.href} className={className} title={item.label} aria-current={active ? "page" : undefined} onClick={state.closeMenu}>
      {content}
    </Link>
  );
}

export default function LinuxNavigation({ state }: LinuxNavigationProps) {
  const { sidebarCollapsed, toggleSidebar } = usePlatform();
  const model = buildNavigationModel(state);
  const { pathname, user, profile, profileName, initial, profileHref, accountReady } = state;
  const accountGroup = model.moreGroups.find((group) => group.id === "account");

  return (
    <>
      <header className="linux-headerbar">
        <div className="linux-headerbar-leading">
          <button
            type="button"
            className="linux-header-button linux-compact-only"
            onClick={state.toggleMenu}
            aria-label="Open navigation"
            aria-expanded={state.menuOpen}
          >
            <PlatformIcon name="menu" platform="linux" className="h-5 w-5" />
          </button>
          <button
            type="button"
            className="linux-header-button linux-desktop-only"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title="Toggle sidebar (Ctrl+B)"
          >
            <PlatformIcon name="sidebar" platform="linux" className="h-5 w-5" />
          </button>
          <BrandMark compact onClick={state.closeMenu} className="linux-header-brand" />
        </div>
        <div className="linux-headerbar-title">{pageTitle(pathname)}</div>
        <div className="linux-headerbar-actions">
          <Link href="/search" className="linux-header-button" aria-label="Search catalog" title="Search (Ctrl+K)">
            <PlatformIcon name="search" platform="linux" className="h-5 w-5" />
          </Link>
          {accountReady && <NotificationBell key={user!.id} userId={user!.id} />}
          {accountReady && (
            <Link href={profileHref} className="linux-header-avatar" aria-label={`Open ${profileName}'s profile`}>
              {profile?.avatar_url ? (
                <Image src={profile.avatar_url} alt="" fill unoptimized sizes="30px" className="object-cover" />
              ) : (
                <span>{initial}</span>
              )}
            </Link>
          )}
          {accountReady && (
            <Link href="/upload" className="linux-suggested-button">
              <PlatformIcon name="upload" platform="linux" className="h-4 w-4" />
              <span>Publish</span>
            </Link>
          )}
        </div>
      </header>

      {state.menuOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="platform-scrim linux-compact-scrim"
          onClick={state.closeMenu}
        />
      )}

      <aside className={`linux-sidebar${state.menuOpen ? " is-open" : ""}`} aria-label="Application navigation">
        <div className="linux-sidebar-scroll">
          {accountReady && (
            <Link href={profileHref} className="linux-profile-row" onClick={state.closeMenu}>
              <span className="linux-avatar">
                {profile?.avatar_url ? (
                  <Image src={profile.avatar_url} alt="" fill unoptimized sizes="38px" className="object-cover" />
                ) : (
                  <span>{initial}</span>
                )}
              </span>
              <span className="linux-profile-copy">
                <strong>
                  {profileName}
                  {profile?.is_verified && <VerifiedBadge className="h-3.5 w-3.5" />}
                </strong>
                {state.profileUsername && <small>@{state.profileUsername}</small>}
              </span>
            </Link>
          )}
          {model.desktopGroups.map((group) => (
            <section key={group.id} className="linux-nav-group">
              <h2>{group.label}</h2>
              <div className="linux-nav-list">
                {group.items.map((item) => <LinuxNavItem key={`${group.id}-${item.href}`} item={item} state={state} />)}
              </div>
            </section>
          ))}
          {accountGroup && (
            <section className="linux-nav-group">
              <h2>{accountGroup.label}</h2>
              <div className="linux-nav-list">
                {accountGroup.items.map((item) => <LinuxNavItem key={item.href} item={item} state={state} />)}
              </div>
            </section>
          )}
          <section className="linux-nav-group">
            <h2>Support</h2>
            <div className="linux-nav-list">
              {model.legalItems.map((item) => <LinuxNavItem key={item.href} item={item} state={state} />)}
            </div>
          </section>
        </div>
        <div className="linux-sidebar-foot">
          {user && (
            <button type="button" onClick={() => void state.signOut()} className="linux-signout">
              <PlatformIcon name="logout" platform="linux" className="h-4 w-4" />
              <span>Log out</span>
            </button>
          )}
          <p>ReadIt for Linux</p>
        </div>
      </aside>
    </>
  );
}
