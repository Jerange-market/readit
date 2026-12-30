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

type WindowsNavigationProps = { state: ReaditNavigationState };

function pageTitle(pathname: string) {
  if (pathname === "/fyp" || pathname === "/") return "Discover";
  if (pathname.startsWith("/search")) return "Catalog";
  if (pathname.startsWith("/me")) return "My Library";
  if (pathname.startsWith("/studio")) return "Writing Studio";
  if (pathname.startsWith("/upload")) return "Publish a book";
  if (pathname.startsWith("/dashboard")) return "Author dashboard";
  if (pathname.startsWith("/settings")) return "Settings";
  if (pathname.startsWith("/notifications")) return "Notifications";
  if (pathname.startsWith("/reports")) return "My reports";
  if (pathname.startsWith("/admin/users")) return "Manage accounts";
  if (pathname.startsWith("/admin/updates")) return "App updates";
  if (pathname.startsWith("/admin/uploads")) return "Upload moderation";
  if (pathname.startsWith("/admin/reports")) return "Reports and copyright claims";
  if (pathname.startsWith("/u/")) return "Profile";
  if (pathname.startsWith("/works/")) return "Book details";
  return "ReadIt";
}

function WindowsNavItem({ item, state }: { item: NavItem; state: ReaditNavigationState }) {
  const active = state.isActive(item.href);
  const isExternal = item.href.startsWith("http");
  const content = (
    <>
      <span className="windows-nav-icon">
        <PlatformIcon name={item.icon} platform="windows" className="h-[18px] w-[18px]" />
      </span>
      <span className="windows-nav-label">{item.label}</span>
      {typeof item.badge === "number" && item.badge > 0 && (
        <span className="windows-badge">{item.badge > 99 ? "99+" : item.badge}</span>
      )}
    </>
  );
  const className = `windows-nav-item${active ? " is-active" : ""}${item.accent ? " is-accent" : ""}`;
  if (isExternal) {
    return (
      <a href={item.href} target="_blank" rel="noopener noreferrer" className={className} title={item.label}>
        {content}
      </a>
    );
  }
  return (
    <Link
      href={item.href}
      className={className}
      title={item.label}
      aria-current={active ? "page" : undefined}
      onClick={state.closeMenu}
    >
      {content}
    </Link>
  );
}

export default function WindowsNavigation({ state }: WindowsNavigationProps) {
  const { sidebarCollapsed, toggleSidebar } = usePlatform();
  const model = buildNavigationModel(state);
  const { pathname, user, profile, profileName, initial, profileHref, accountReady } = state;
  const accountGroup = model.moreGroups.find((group) => group.id === "account");

  return (
    <>
      <aside className="windows-sidebar" aria-label="Application navigation">
        <div className="windows-sidebar-head">
          <BrandMark compact={sidebarCollapsed} subtitle="Desktop" />
          <button
            type="button"
            className="windows-sidebar-toggle"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? "Expand navigation pane" : "Collapse navigation pane"}
            title={sidebarCollapsed ? "Expand navigation pane (Ctrl+B)" : "Collapse navigation pane (Ctrl+B)"}
          >
            <PlatformIcon name="sidebar" platform="windows" className="h-[18px] w-[18px]" />
          </button>
        </div>

        <div className="windows-sidebar-scroll">
          {model.desktopGroups.map((group) => (
            <section key={group.id} className="windows-nav-group">
              <h2>{group.label}</h2>
              {group.items.map((item) => (
                <WindowsNavItem key={`${group.id}-${item.href}`} item={item} state={state} />
              ))}
            </section>
          ))}
          {accountGroup && (
            <section className="windows-nav-group">
              <h2>Account</h2>
              {accountGroup.items.map((item) => <WindowsNavItem key={item.href} item={item} state={state} />)}
            </section>
          )}
          <section className="windows-nav-group windows-nav-legal">
            <h2>Legal</h2>
            {model.legalItems.map((item) => <WindowsNavItem key={item.href} item={item} state={state} />)}
          </section>
        </div>

        <div className="windows-sidebar-foot">
          {accountReady && (
            <Link href={profileHref} className="windows-account-card">
              <span className="windows-avatar">
                {profile?.avatar_url ? (
                  <Image src={profile.avatar_url} alt="" fill unoptimized sizes="36px" className="object-cover" />
                ) : (
                  <span>{initial}</span>
                )}
              </span>
              <span className="windows-account-copy">
                <strong>
                  {profileName}
                  {profile?.is_verified && <VerifiedBadge className="h-3.5 w-3.5" />}
                </strong>
                {state.profileUsername && <small>@{state.profileUsername}</small>}
              </span>
            </Link>
          )}
          {user && (
            <button type="button" onClick={() => void state.signOut()} className="windows-signout" title="Log out">
              <PlatformIcon name="logout" platform="windows" className="h-[17px] w-[17px]" />
              <span>Log out</span>
            </button>
          )}
        </div>
      </aside>

      <header className="windows-commandbar">
        <div className="windows-commandbar-leading">
          <button
            type="button"
            className="windows-command-button"
            onClick={toggleSidebar}
            aria-label="Toggle navigation pane"
            title="Toggle navigation pane (Ctrl+B)"
          >
            <PlatformIcon name="sidebar" platform="windows" className="h-[18px] w-[18px]" />
          </button>
          <div className="windows-command-title">
            <span className="windows-command-eyebrow">ReadIt</span>
            <h1>{pageTitle(pathname)}</h1>
          </div>
        </div>
        <div className="windows-commandbar-actions">
          <Link href="/search" className="windows-search-box" aria-label="Search catalog">
            <PlatformIcon name="search" platform="windows" className="h-[16px] w-[16px]" />
            <span>Search books, authors, genres</span>
            <kbd>Ctrl K</kbd>
          </Link>
          {accountReady && <NotificationBell key={user!.id} userId={user!.id} />}
          {accountReady && (
            <Link href="/upload" className="windows-accent-button">
              <PlatformIcon name="upload" platform="windows" className="h-4 w-4" />
              <span>Publish</span>
            </Link>
          )}
        </div>
      </header>
    </>
  );
}
