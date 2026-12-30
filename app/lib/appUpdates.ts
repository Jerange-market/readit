import { version as packageVersion } from "../../package.json";

export type AppPlatform = "web" | "windows" | "macos" | "linux" | "ios" | "android";
export type AppReleasePlatform = "all" | AppPlatform;

export type AppRelease = {
  id: string;
  version: string;
  title: string;
  notes: string;
  platform: AppReleasePlatform;
  download_url: string | null;
  is_required: boolean;
  published_at: string | null;
};

export type RuntimeAppInfo = {
  platform: AppPlatform;
  version: string;
  isNative: boolean;
};

export const APP_VERSION = packageVersion;
export const DEFAULT_RELEASE_DOWNLOAD_URL = "https://github.com/Jerange-market/readit/releases/latest";
export const DISMISSED_UPDATE_KEY_PREFIX = "readit-app-update-dismissed:";

declare global {
  interface Window {
    readitDesktop?: {
      version?: string;
      platform?: string;
      openExternal: (url: string) => Promise<void>;
      retryLoad?: () => Promise<void>;
      onMenuAction?: (callback: (action: { type?: string; path?: string }) => void) => () => void;
    };
  }
}

export function parseVersion(value: string): number[] | null {
  const normalized = value.trim().replace(/^v/i, "").split(/[-+]/)[0];
  if (!/^\d+(?:\.\d+){0,2}$/.test(normalized)) return null;
  return normalized.split(".").map((part) => Number.parseInt(part, 10));
}

export function compareVersions(left: string, right: string): number {
  const leftParts = parseVersion(left);
  const rightParts = parseVersion(right);
  if (!leftParts || !rightParts) return 0;
  const length = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < length; index += 1) {
    const leftValue = leftParts[index] ?? 0;
    const rightValue = rightParts[index] ?? 0;
    if (leftValue !== rightValue) return leftValue > rightValue ? 1 : -1;
  }
  return 0;
}

export function isNewerVersion(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0;
}

export function releaseMatchesPlatform(platform: string, runtimePlatform: AppPlatform): boolean {
  return platform === "all" || platform === runtimePlatform;
}

export function normalizeDesktopPlatform(platform: string): AppPlatform {
  if (platform === "win32" || platform === "windows") return "windows";
  if (platform === "darwin" || platform === "macos" || platform === "mac") return "macos";
  if (platform === "linux") return "linux";
  return "web";
}

export function detectRuntimeAppInfo(): RuntimeAppInfo {
  if (typeof window === "undefined") {
    return { platform: "web", version: APP_VERSION, isNative: false };
  }

  const desktop = window.readitDesktop;
  if (desktop?.version) {
    return {
      platform: normalizeDesktopPlatform(desktop.platform ?? ""),
      version: desktop.version,
      isNative: true,
    };
  }

  // Desktop and Capacitor builds append a token to the user agent so the
  // hosted web bundle can identify the installed native platform and version.
  const nativeMatch = navigator.userAgent.match(
    /ReadItApp\/([0-9]+(?:\.[0-9]+)*)\s+(Windows|macOS|Linux|Android|iOS)\b/i,
  );
  if (nativeMatch) {
    const platformToken = nativeMatch[2].toLowerCase();
    const platform: AppPlatform = platformToken === "windows"
      ? "windows"
      : platformToken === "macos"
        ? "macos"
        : platformToken === "linux"
          ? "linux"
          : platformToken === "ios"
            ? "ios"
            : "android";
    return {
      platform,
      version: nativeMatch[1],
      isNative: true,
    };
  }

  return { platform: "web", version: APP_VERSION, isNative: false };
}

export function selectAvailableUpdate(releases: AppRelease[], runtime: RuntimeAppInfo): AppRelease | null {
  const compatible = releases.filter((release) => (
    releaseMatchesPlatform(release.platform, runtime.platform)
    && isNewerVersion(release.version, runtime.version)
  ));
  if (compatible.length === 0) return null;
  return compatible.reduce((best, candidate) => {
    const versionCompare = compareVersions(candidate.version, best.version);
    if (versionCompare > 0) return candidate;
    if (versionCompare < 0) return best;
    const candidateTime = candidate.published_at ? Date.parse(candidate.published_at) : 0;
    const bestTime = best.published_at ? Date.parse(best.published_at) : 0;
    return candidateTime > bestTime ? candidate : best;
  });
}

export function dismissedUpdateKey(runtime: RuntimeAppInfo, releaseId: string) {
  return `${DISMISSED_UPDATE_KEY_PREFIX}${runtime.platform}:${runtime.version}:${releaseId}`;
}
