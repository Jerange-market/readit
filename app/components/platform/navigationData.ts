import { LEGAL_LINKS } from "../../lib/legalLinks";
import type { PlatformIconName } from "./PlatformIcon";
import type { ReaditNavigationState } from "./useReaditNavigation";

export type NavItem = {
  href: string;
  label: string;
  shortLabel?: string;
  icon: PlatformIconName;
  accent?: boolean;
  badge?: number;
  description?: string;
};

export type NavGroup = {
  id: string;
  label: string;
  items: NavItem[];
};

export type NavigationModel = {
  discover: NavItem;
  catalog: NavItem;
  library: NavItem;
  studio: NavItem;
  upload: NavItem;
  dashboard: NavItem;
  settings: NavItem;
  notifications: NavItem;
  reports: NavItem;
  accountItems: NavItem[];
  primaryGroups: NavGroup[];
  desktopGroups: NavGroup[];
  moreGroups: NavGroup[];
  legalItems: NavItem[];
  signedOutItems: NavItem[];
};

export function buildNavigationModel(state: ReaditNavigationState): NavigationModel {
  const discover: NavItem = { href: "/fyp", label: "Discover", shortLabel: "Discover", icon: "discover", description: "Books ranked for you" };
  const catalog: NavItem = { href: "/search", label: "Catalog", shortLabel: "Catalog", icon: "search", description: "Search every title" };
  const library: NavItem = { href: "/me", label: "My Library", shortLabel: "Library", icon: "library", description: "Shelves, progress, quotes" };
  const studio: NavItem = { href: "/studio", label: "Writing Studio", shortLabel: "Studio", icon: "studio", accent: true, description: "Write and publish" };
  const upload: NavItem = { href: "/upload", label: "Publish a book", shortLabel: "Publish", icon: "upload", accent: true, description: "Upload a manuscript" };
  const dashboard: NavItem = { href: "/dashboard", label: "Author dashboard", shortLabel: "Authors", icon: "dashboard", description: "Your published works" };
  const settings: NavItem = { href: "/settings", label: "Settings", shortLabel: "Settings", icon: "settings", description: "Reading and account" };
  const notifications: NavItem = { href: "/notifications", label: "Notifications", icon: "flag", description: "Mentions, replies and updates" };
  const reports: NavItem = { href: "/reports", label: "My reports", icon: "reports", description: "Content reports and copyright claims" };

  const accountItems: NavItem[] = [
    { ...library, description: "Shelves, progress, notes, quotes" },
    { ...dashboard, description: "Published books and reader activity" },
    { ...studio, description: "Draft, format and publish a manuscript" },
    { ...upload, description: "Submit an existing book file" },
    { ...notifications, description: "Mentions, replies and reader updates" },
    { ...reports, description: "Content reports and copyright claims" },
    { ...settings, description: "Account, reading, notifications, privacy" },
  ];

  const primaryGroups: NavGroup[] = [
    {
      id: "read",
      label: "Read",
      items: [discover, catalog, ...(state.accountReady ? [library] : [])],
    },
    {
      id: "create",
      label: "Create",
      items: state.accountReady ? [studio, upload, dashboard] : [studio, upload],
    },
    {
      id: "workspace",
      label: "Workspace",
      items: [settings],
    },
  ];

  const moreGroups: NavGroup[] = [
    ...primaryGroups,
    ...(state.accountReady && state.isModerator
      ? [{
          id: "moderation",
          label: "Moderation",
          items: [
            ...(state.isAdmin
              ? [
                  { href: "/admin/users", label: "Manage accounts", icon: "users" as PlatformIconName, description: "Users, roles and access" },
                  { href: "/admin/updates", label: "App updates", icon: "updates" as PlatformIconName, description: "Publish in-app release notices" },
                ]
              : []),
            {
              href: "/admin/uploads",
              label: "Upload moderation",
              icon: "upload" as PlatformIconName,
              badge: state.moderationCounts.pendingUploads,
              description: "Review pending manuscripts",
            },
            {
              href: "/admin/reports",
              label: "Reports and copyright claims",
              icon: "reports" as PlatformIconName,
              badge: state.moderationCounts.openReports,
              description: "Triage reader reports",
            },
          ],
        }]
      : []),
    state.accountReady
      ? { id: "account", label: "Account", items: [notifications, reports] }
      : {
          id: "account",
          label: "Account",
          items: [
            { href: "/login", label: "Log in", icon: "login" },
            { href: "/signup", label: "Sign up", icon: "user" },
            { href: "/forgot-password", label: "Forgot password", icon: "settings" },
          ],
        },
  ];

  const desktopGroups: NavGroup[] = [
    primaryGroups[0],
    primaryGroups[1],
    ...moreGroups.filter((group) => group.id === "moderation"),
    primaryGroups[2],
  ].filter((group) => group.items.length > 0);

  const legalItems: NavItem[] = [
    { href: LEGAL_LINKS.about, label: "About Us", icon: "about" },
    { href: LEGAL_LINKS.terms, label: "Terms & Conditions", icon: "terms" },
    { href: LEGAL_LINKS.privacy, label: "Privacy Policy", icon: "privacy" },
    { href: LEGAL_LINKS.contentPolicy, label: "Content Policy", icon: "policy" },
  ];

  const signedOutItems: NavItem[] = [
    { href: "/login", label: "Log in", icon: "login" },
    { href: "/signup", label: "Sign up", icon: "user" },
    { href: "/forgot-password", label: "Forgot password", icon: "settings" },
  ];

  return {
    discover,
    catalog,
    library,
    studio,
    upload,
    dashboard,
    settings,
    notifications,
    reports,
    accountItems,
    primaryGroups,
    desktopGroups,
    moreGroups,
    legalItems,
    signedOutItems,
  };
}

export function mobileTabs(model: NavigationModel, state: ReaditNavigationState): NavItem[] {
  if (!state.accountReady) {
    return [
      { href: "/login", label: "Log in", shortLabel: "Log in", icon: "login" },
      model.catalog,
      model.settings,
    ];
  }
  return [model.discover, model.catalog, model.library, model.studio];
}
