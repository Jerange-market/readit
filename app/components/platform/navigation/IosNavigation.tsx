"use client";

import Image from "next/image";
import Link from "next/link";
import PlatformIcon from "../PlatformIcon";
import BrandMark from "../BrandMark";
import NotificationBell from "../../NotificationBell";
import VerifiedBadge from "../../VerifiedBadge";
import { buildNavigationModel, mobileTabs, type NavItem } from "../navigationData";
import type { ReaditNavigationState } from "../useReaditNavigation";

type IosNavigationProps = {
  state: ReaditNavigationState;
};

function IosRow({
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
  const content = (
    <>
      <span className="ios-row-icon">
        <PlatformIcon name={item.icon} platform="ios" className="h-[19px] w-[19px]" />
      </span>
      <span className="ios-row-label">{item.label}</span>
      {typeof item.badge === "number" && item.badge > 0 && (
        <span className="ios-row-badge">{item.badge > 99 ? "99+" : item.badge}</span>
      )}
      {!isExternal && <PlatformIcon name="chevron-right" platform="ios" className="ios-row-chevron h-4 w-4" />}
    </>
  );
  const className = `ios-row${active ? " is-active" : ""}${item.accent ? " is-accent" : ""}`;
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

function IosSidebarGroup({ state, items, title }: { state: ReaditNavigationState; items: NavItem[]; title: string }) {
  return (
    <section className="ios-sidebar-group">
      <h2>{title}</h2>
      <div className="ios-sidebar-list">
        {items.map((item) => (
          <IosRow key={item.href} item={item} state={state} onNavigate={state.closeMenu} />
        ))}
      </div>
    </section>
  );
}

export default function IosNavigation({ state }: IosNavigationProps) {
  const model = buildNavigationModel(state);
  const tabs = mobileTabs(model, state);
  const { user, profile, profileName, initial, profileHref, accountReady } = state;

  return (
    <>
      <header className="ios-navbar">
        <div className="ios-navbar-inner">
          <div className="ios-navbar-leading">
            <BrandMark compact onClick={state.closeMenu} className="ios-navbar-brand" />
          </div>
          <div className="ios-navbar-actions">
            <Link href="/search" className="ios-nav-button" aria-label="Search catalog" title="Search">
              <PlatformIcon name="search" platform="ios" className="h-[20px] w-[20px]" />
            </Link>
            {accountReady && (
              <>
                <NotificationBell key={user!.id} userId={user!.id} />
                <Link href={profileHref} className="ios-nav-avatar" aria-label={`Open ${profileName}'s profile`}>
                  {profile?.avatar_url ? (
                    <Image src={profile.avatar_url} alt="" fill unoptimized sizes="34px" className="object-cover" />
                  ) : (
                    <span>{initial}</span>
                  )}
                </Link>
              </>
            )}
            {!accountReady && (
              <Link href="/login" className="ios-nav-link">
                Log in
              </Link>
            )}
          </div>
        </div>
      </header>

      <aside className="ios-sidebar" aria-label="Sidebar navigation">
        <div className="ios-sidebar-top">
          <BrandMark subtitle="ReadIt Library" onClick={state.closeMenu} />
          {accountReady ? (
            <Link href={profileHref} className="ios-sidebar-profile">
              <span className="ios-sidebar-avatar">
                {profile?.avatar_url ? (
                  <Image src={profile.avatar_url} alt="" fill unoptimized sizes="40px" className="object-cover" />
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
            </Link>
          ) : (
            <div className="ios-sidebar-auth">
              <Link href="/login" className="ios-button ios-button-filled">Log in</Link>
              <Link href="/signup" className="ios-button">Sign up</Link>
            </div>
          )}
        </div>
        <div className="ios-sidebar-body">
          {model.moreGroups.map((group) => (
            <IosSidebarGroup key={group.id} state={state} items={group.items} title={group.label} />
          ))}
          <IosSidebarGroup state={state} items={model.legalItems} title="Legal & support" />
        </div>
        {user && (
          <div className="ios-sidebar-foot">
            <button type="button" onClick={() => void state.signOut()} className="ios-row ios-signout-row">
              <span className="ios-row-icon"><PlatformIcon name="logout" platform="ios" className="h-[19px] w-[19px]" /></span>
              <span className="ios-row-label">Log out</span>
            </button>
          </div>
        )}
      </aside>

      <nav className="ios-tabbar" aria-label="Primary navigation">
        {tabs.map((item) => {
          const active = state.isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`ios-tab${active ? " is-active" : ""}${item.accent ? " is-accent" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <PlatformIcon name={item.icon} platform="ios" className="h-[24px] w-[24px]" />
              <span>{item.shortLabel ?? item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`ios-tab${state.menuOpen ? " is-active" : ""}`}
          onClick={state.toggleMenu}
          aria-expanded={state.menuOpen}
        >
          <PlatformIcon name="more" platform="ios" className="h-[24px] w-[24px]" />
          <span>More</span>
        </button>
      </nav>

      {state.menuOpen && (
        <div className="platform-drawer-layer ios-sheet-layer">
          <button type="button" aria-label="Close menu" className="platform-scrim ios-sheet-scrim" onClick={state.closeMenu} />
          <section role="dialog" aria-modal="true" aria-label="More options" className="ios-more-sheet">
            <div className="ios-sheet-grabber" aria-hidden="true" />
            <div className="ios-sheet-head">
              <div>
                <h2>More</h2>
                <p>ReadIt</p>
              </div>
              <button type="button" className="ios-sheet-close" onClick={state.closeMenu} aria-label="Close menu">
                <PlatformIcon name="close" platform="ios" className="h-5 w-5" />
              </button>
            </div>
            {accountReady && (
              <Link href={profileHref} onClick={state.closeMenu} className="ios-sheet-profile">
                <span className="ios-sheet-avatar">
                  {profile?.avatar_url ? (
                    <Image src={profile.avatar_url} alt="" fill unoptimized sizes="46px" className="object-cover" />
                  ) : (
                    <span>{initial}</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <strong>
                    {profileName}
                    {profile?.is_verified && <VerifiedBadge className="h-4 w-4" />}
                  </strong>
                  {state.profileUsername && <small>@{state.profileUsername}</small>}
                </span>
                <PlatformIcon name="chevron-right" platform="ios" className="h-4 w-4 text-slate-500" />
              </Link>
            )}
            <div className="ios-sheet-scroll">
              {model.moreGroups.map((group) => (
                <section key={group.id} className="ios-sheet-group">
                  <h3>{group.label}</h3>
                  <div className="ios-sheet-list">
                    {group.items.map((item) => (
                      <IosRow key={`${group.id}-${item.href}`} item={item} state={state} onNavigate={state.closeMenu} />
                    ))}
                  </div>
                </section>
              ))}
              <section className="ios-sheet-group">
                <h3>Support & legal</h3>
                <div className="ios-sheet-list">
                  {model.legalItems.map((item) => (
                    <IosRow key={item.href} item={item} state={state} onNavigate={state.closeMenu} />
                  ))}
                </div>
              </section>
              {user && (
                <button type="button" onClick={() => void state.signOut()} className="ios-sheet-signout">
                  Log out
                </button>
              )}
              <p className="ios-sheet-footnote">ReadIt for iOS · Designed for iPhone and iPad</p>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
