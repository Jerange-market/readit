import type { UiPlatform } from "../../lib/platform";

export type PlatformIconName =
  | "discover"
  | "search"
  | "library"
  | "dashboard"
  | "studio"
  | "upload"
  | "settings"
  | "menu"
  | "close"
  | "more"
  | "user"
  | "users"
  | "updates"
  | "reports"
  | "about"
  | "terms"
  | "privacy"
  | "policy"
  | "login"
  | "logout"
  | "profile"
  | "chevron-right"
  | "back"
  | "forward"
  | "sidebar"
  | "book"
  | "sparkle"
  | "flag";

type PlatformIconProps = {
  name: PlatformIconName;
  platform?: UiPlatform;
  className?: string;
  filled?: boolean;
};

function FilledAndroidIcon({ name, className }: { name: PlatformIconName; className: string }) {
  const common = { viewBox: "0 0 24 24", fill: "currentColor", className, "aria-hidden": true as const };
  switch (name) {
    case "discover":
      return (
        <svg {...common}>
          <path d="M12 2.6 14.4 8l5.6 1.9-4.1 4 1 5.7L12 16.8 7.1 19.6l1-5.7-4.1-4L9.6 8 12 2.6Z" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <path d="M10.5 3.5a7 7 0 1 0 4.34 12.49l4.33 4.34 1.42-1.42-4.34-4.33A7 7 0 0 0 10.5 3.5Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z" />
        </svg>
      );
    case "library":
      return (
        <svg {...common}>
          <path d="M4 3.5h13.5A2.5 2.5 0 0 1 20 6v15H6.5A2.5 2.5 0 0 1 4 18.5v-15Zm2 14.5a1 1 0 0 0 1 1h11V5.5H6v12.5Zm2.5-9h7v1.7h-7V9Zm0 3.4h7v1.7h-7v-1.7Z" />
        </svg>
      );
    case "studio":
      return (
        <svg {...common}>
          <path d="M16.9 3.2a2.6 2.6 0 0 1 3.7 3.7L8.4 19.1 3 20.6l1.5-5.4L16.9 3.2Zm1.5 2.2-1 1 1.2 1.2 1-1a.6.6 0 0 0-.9-.9l-.3-.3Z" />
        </svg>
      );
    case "upload":
      return (
        <svg {...common}>
          <path d="M11 15.5h2V8.8l2.6 2.6 1.4-1.4L12 5l-5 5 1.4 1.4L11 8.8v6.7ZM5 18h14v2H5v-2Z" />
        </svg>
      );
    case "dashboard":
      return (
        <svg {...common}>
          <path d="M3 3h8v8H3V3Zm10 0h8v5h-8V3ZM13 10h8v11h-8V10ZM3 13h8v8H3v-8Z" />
        </svg>
      );
    case "user":
    case "profile":
      return (
        <svg {...common}>
          <path d="M12 3.5a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4ZM4 21a8 8 0 0 1 16 0H4Z" />
        </svg>
      );
    default:
      return null;
  }
}

export default function PlatformIcon({ name, platform = "web", className = "h-5 w-5", filled = false }: PlatformIconProps) {
  if (platform === "android" && filled) {
    const filledIcon = FilledAndroidIcon({ name, className });
    if (filledIcon) return filledIcon;
  }

  const strokeWidth = platform === "android" ? 2 : platform === "windows" ? 1.6 : 1.8;
  const common = {
    viewBox: "0 0 24 24",
    className,
    fill: "none",
    stroke: "currentColor",
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (name) {
    case "discover":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m15.2 8.8-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1Z" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
      );
    case "library":
      return (
        <svg {...common}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
          <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
          <path d="M8 7h8" />
        </svg>
      );
    case "dashboard":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="8" height="8" rx="1.5" />
          <rect x="13" y="3" width="8" height="5" rx="1.5" />
          <rect x="13" y="10" width="8" height="11" rx="1.5" />
          <rect x="3" y="13" width="8" height="8" rx="1.5" />
        </svg>
      );
    case "studio":
      return (
        <svg {...common}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
        </svg>
      );
    case "upload":
      return (
        <svg {...common}>
          <path d="M12 16V5m0 0L8 9m4-4 4 4M5 19h14" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
          <circle cx="15" cy="7" r="2" />
          <circle cx="9" cy="17" r="2" />
        </svg>
      );
    case "menu":
      return (
        <svg {...common}>
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      );
    case "close":
      return (
        <svg {...common}>
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      );
    case "more":
      return (
        <svg {...common}>
          <circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="19" cy="12" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case "user":
    case "profile":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      );
    case "users":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
          <path d="M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.2a6 6 0 0 1 3.5 5.8" />
        </svg>
      );
    case "updates":
      return (
        <svg {...common}>
          <path d="M12 3v11m0 0-4-4m4 4 4-4" />
          <path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
        </svg>
      );
    case "reports":
      return (
        <svg {...common}>
          <path d="M5 21V5m0 0c5-4 9 4 14 0v10c-5 4-9-4-14 0" />
        </svg>
      );
    case "about":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
      );
    case "terms":
      return (
        <svg {...common}>
          <path d="M6 3h9l4 4v14H6V3Z" />
          <path d="M15 3v4h4M9 12h6M9 16h6" />
        </svg>
      );
    case "privacy":
      return (
        <svg {...common}>
          <path d="M12 3 5 6v5c0 4.7 3 8.3 7 10 4-1.7 7-5.3 7-10V6l-7-3Z" />
          <path d="m9.2 12 2 2 3.6-3.6" />
        </svg>
      );
    case "policy":
      return (
        <svg {...common}>
          <path d="M12 3v18M5 7h14M6.5 7 4 13h5L6.5 7ZM17.5 7 15 13h5l-2.5-6Z" />
        </svg>
      );
    case "login":
      return (
        <svg {...common}>
          <path d="M14 5h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h11" />
        </svg>
      );
    case "logout":
      return (
        <svg {...common}>
          <path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" />
        </svg>
      );
    case "chevron-right":
      return (
        <svg {...common}>
          <path d="m9 6 6 6-6 6" />
        </svg>
      );
    case "back":
      return (
        <svg {...common}>
          <path d="M19 12H5m6-6-6 6 6 6" />
        </svg>
      );
    case "forward":
      return (
        <svg {...common}>
          <path d="M5 12h14m-6-6 6 6-6 6" />
        </svg>
      );
    case "sidebar":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16" />
        </svg>
      );
    case "book":
      return (
        <svg {...common}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
          <path d="M4 18.5A2.5 2.5 0 0 0 6.5 21H20" />
        </svg>
      );
    case "sparkle":
      return (
        <svg {...common}>
          <path d="M12 3.5 13.7 8l4.5 1.7-4.5 1.7L12 16l-1.7-4.6L5.8 9.7 10.3 8 12 3.5Z" />
          <path d="m18.5 15.5.8 2.5 2.5.8-2.5.8-.8 2.4-.8-2.4-2.5-.8 2.5-.8.8-2.5Z" />
        </svg>
      );
    case "flag":
    default:
      return (
        <svg {...common}>
          <path d="M5 21V5m0 0c5-4 9 4 14 0v10c-5 4-9-4-14 0" />
        </svg>
      );
  }
}
