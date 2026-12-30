"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePlatform } from "../PlatformProvider";
import PlatformIcon from "../PlatformIcon";
import BrandMark from "../BrandMark";
import NotificationBell from "../../NotificationBell";
import VerifiedBadge from "../../VerifiedBadge";
import { buildNavigationModel, type NavItem } from "../navigationData";
import type { ReaditNavigationState } from "../useReaditNavigation";

type MacosNavigationProps = { state: ReaditNavigationState };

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
  if (pathname.startsWith("/works/")) return "Book";
  return "ReadIt";
}

function MacNavItem({ item, state }: { item: NavItem; state: ReaditNavigationState }) {
  const active = state.isActive(item.href);
  const isExternal = item.href.startsWith("http");
  const content = (
    <>
      <span className="mac-nav-icon">
        <PlatformIcon name={item.icon} platform="macos" className="h-[17px] w-[17px]" />
      </span>
      <span className="mac-nav-label">{item.label}</span>
      {typeof item.badge === "number" && item.badge > 0 && (
        <span className="mac-badge">{item.badge > 99 ? "99+" : item.badge}</span>
      )}
    </>
  );
  const className = `mac-nav-item${active ? " is-active" : ""}${item.accent ? " is-accent" : ""}`;
  if (isExternal) {
    return (
      <a href={item.href} target="_blank" rel="noopener noreferrer" className={className} title={item.label}>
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

export default function MacosNavigation({ state }: MacosNavigationProps) {
  const router = useRouter();
  const { sidebarCollapsed, toggleSidebar } = usePlatform();
  const model = buildNavigationModel(state);
  const { pathname, user, profile, profileName, initial, profileHref, accountReady } = state;
  const accountGroup = model.moreGroups.find((group) => group.id === "account");

  return (
    <>
      <div className="mac-window-drag" aria-hidden="true" />
      <aside className="mac-sidebar" aria-label="Sidebar navigation">
        <div className="mac-sidebar-brand">
          <BrandMark compact={sidebarCollapsed} subtitle="Library" onClick={state.closeMenu} />
        </div>
        <div className="mac-sidebar-scroll">
          {model.desktopGroups.map((group) => (
            <section key={group.id} className="mac-nav-group">
              <h2>{group.label}</h2>
              <div className="mac-nav-list">
                {group.items.map((item) => <MacNavItem key={`${group.id}-${item.href}`} item={item} state={state} />)}
              </div>
            </section>
          ))}
          {accountGroup && (
            <section className="mac-nav-group">
              <h2>{accountGroup.label}</h2>
              <div className="mac-nav-list">
                {accountGroup.items.map((item) => <MacNavItem key={item.href} item={item} state={state} />)}
              </div>
            </section>
          )}
          <section className="mac-nav-group mac-nav-legal">
            <h2>Support</h2>
            <div className="mac-nav-list">
              {model.legalItems.map((item) => <MacNavItem key={item.href} item={item} state={state} />)}
            </div>
          </section>
        </div>
        <div className="mac-sidebar-foot">
          {accountReady && (
            <Link href={profileHref} className="mac-account-card">
              <span className="mac-avatar">
                {profile?.avatar_url ? (
                  <Image src={profile.avatar_url} alt="" fill unoptimized sizes="34px" className="object-cover" />
                ) : (
                  <span>{initial}</span>
                )}
              </span>
              <span className="mac-account-copy">
                <strong>
                  {profileName}
                  {profile?.is_verified && <VerifiedBadge className="h-3.5 w-3.5" />}
                </strong>
                {state.profileUsername && <small>@{state.profileUsername}</small>}
              </span>
            </Link>
          )}
          {user && (
            <button type="button" onClick={() => void state.signOut()} className="mac-signout" title="Log out">
              <PlatformIcon name="logout" platform="macos" className="h-[16px] w-[16px]" />
              <span>Log out</span>
            </button>
          )}
        </div>
      </aside>

      <header className="mac-toolbar">
        <div className="mac-toolbar-leading">
          <div className="mac-nav-buttons">
            <button type="button" className="mac-toolbar-button" onClick={() => router.back()} aria-label="Back" title="Back (⌘[)">
              <PlatformIcon name="back" platform="macos" className="h-[17px] w-[17px]" />
            </button>
            <button type="button" className="mac-toolbar-button" onClick={() => router.forward()} aria-label="Forward" title="Forward (⌘])">
              <PlatformIcon name="forward" platform="macos" className="h-[17px] w-[17px]" />
            </button>
          </div>
          <button
            type="button"
            className="mac-toolbar-button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
            title={sidebarCollapsed ? "Show sidebar (⌘B)" : "Hide sidebar (⌘B)"}
          >
            <PlatformIcon name="sidebar" platform="macos" className="h-[17px] w-[17px]" />
          </button>
          <h1 className="mac-toolbar-title">{pageTitle(pathname)}</h1>
        </div>
        <div className="mac-toolbar-actions">
          <Link href="/search" className="mac-search-field" aria-label="Search catalog">
            <PlatformIcon name="search" platform="macos" className="h-[15px] w-[15px]" />
            <span>Search</span>
            <kbd>⌘K</kbd>
          </Link>
          {accountReady && <NotificationBell key={user!.id} userId={user!.id} />}
          {accountReady && (
            <Link href="/studio" className="mac-toolbar-primary" title="Open Writing Studio (⌘N)">
              <PlatformIcon name="studio" platform="macos" className="h-4 w-4" />
              <span>Write</span>
            </Link>
          )}
        </div>
      </header>
    </>
  );
}
