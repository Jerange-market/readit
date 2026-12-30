import { APP_VERSION, detectRuntimeAppInfo, type AppPlatform, type RuntimeAppInfo } from "./appUpdates";

export type UiPlatform = AppPlatform;
export type PlatformFamily = "material" | "cupertino" | "fluent" | "aqua" | "libadwaita" | "web";

export const UI_PLATFORMS: UiPlatform[] = ["android", "ios", "windows", "macos", "linux", "web"];
export const PLATFORM_PREVIEW_KEY = "readit-platform-preview";
export const PLATFORM_NATIVE_PREVIEW_KEY = "readit-native-preview";

export const PLATFORM_META: Record<UiPlatform, {
  label: string;
  family: PlatformFamily;
  shortLabel: string;
}> = {
  android: { label: "Android", family: "material", shortLabel: "Android" },
  ios: { label: "iOS", family: "cupertino", shortLabel: "iPhone & iPad" },
  windows: { label: "Windows", family: "fluent", shortLabel: "Windows PC" },
  macos: { label: "macOS", family: "aqua", shortLabel: "Mac" },
  linux: { label: "Linux", family: "libadwaita", shortLabel: "Linux desktop" },
  web: { label: "Web", family: "web", shortLabel: "Web" },
};

export type PlatformSnapshot = RuntimeAppInfo & {
  isTouch: boolean;
};

export function isUiPlatform(value: unknown): value is UiPlatform {
  return typeof value === "string" && (UI_PLATFORMS as string[]).includes(value);
}

export function isMobilePlatform(platform: UiPlatform) {
  return platform === "android" || platform === "ios";
}

export function isDesktopPlatform(platform: UiPlatform) {
  return platform === "windows" || platform === "macos" || platform === "linux";
}

export function isAuthPath(pathname: string) {
  return (
    pathname === "/login"
    || pathname === "/signup"
    || pathname === "/forgot-password"
    || pathname === "/reset-password"
    || pathname.startsWith("/auth/")
  );
}

export function isReaderPath(pathname: string) {
  return /^\/works\/[^/]+\/read\/?$/.test(pathname);
}

export function platformFromNativeToken(ua: string): PlatformSnapshot | null {
  const nativeMatch = ua.match(/ReadItApp\/([0-9]+(?:\.[0-9]+)*)\s+(Windows|macOS|Linux|Android|iOS)\b/i);
  if (!nativeMatch) return null;
  const token = nativeMatch[2].toLowerCase();
  const platform: UiPlatform = token === "windows"
    ? "windows"
    : token === "macos"
      ? "macos"
      : token === "linux"
        ? "linux"
        : token === "ios"
          ? "ios"
          : "android";
  return {
    platform,
    version: nativeMatch[1],
    isNative: true,
    isTouch: platform === "android" || platform === "ios",
  };
}

export function platformFromUserAgent(ua: string, maxTouchPoints = 0): UiPlatform {
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) return "ios";
  if (/Windows/i.test(ua)) return "windows";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macos";
  if (/Linux|X11|CrOS/i.test(ua)) return "linux";
  return "web";
}

function readStoredPreview(): { platform: UiPlatform; nativePreview: boolean | null } | null {
  try {
    const platform = window.localStorage.getItem(PLATFORM_PREVIEW_KEY);
    if (!isUiPlatform(platform)) return null;
    const nativeValue = window.localStorage.getItem(PLATFORM_NATIVE_PREVIEW_KEY);
    return {
      platform,
      nativePreview: nativeValue === "1" ? true : nativeValue === "0" ? false : null,
    };
  } catch {
    return null;
  }
}

export function capturePlatformPreviewFromUrl() {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const platformParam = params.get("platform");
    let changed = false;
    if (platformParam === "auto") {
      window.localStorage.removeItem(PLATFORM_PREVIEW_KEY);
      window.localStorage.removeItem(PLATFORM_NATIVE_PREVIEW_KEY);
      changed = true;
    } else if (platformParam && isUiPlatform(platformParam)) {
      window.localStorage.setItem(PLATFORM_PREVIEW_KEY, platformParam);
      changed = true;
    }
    if (params.has("native")) {
      const nativeParam = params.get("native");
      if (nativeParam === "1" || nativeParam === "0") {
        window.localStorage.setItem(PLATFORM_NATIVE_PREVIEW_KEY, nativeParam);
        changed = true;
      }
    }
    return changed;
  } catch {
    return false;
  }
}

export function detectClientPlatformSnapshot(): PlatformSnapshot {
  if (typeof window === "undefined") {
    return { platform: "web", version: APP_VERSION, isNative: false, isTouch: false };
  }

  const preview = readStoredPreview();
  const runtime = detectRuntimeAppInfo();
  const maxTouchPoints = typeof navigator.maxTouchPoints === "number" ? navigator.maxTouchPoints : 0;

  if (preview) {
    if (runtime.isNative && runtime.platform === preview.platform) {
      return {
        platform: preview.platform,
        version: runtime.version,
        isNative: true,
        isTouch: preview.platform === "android" || preview.platform === "ios" || maxTouchPoints > 0,
      };
    }
    return {
      platform: preview.platform,
      version: APP_VERSION,
      isNative: preview.nativePreview === true,
      isTouch: preview.platform === "android" || preview.platform === "ios" || maxTouchPoints > 0,
    };
  }

  if (runtime.isNative) {
    return {
      ...runtime,
      isTouch: runtime.platform === "android" || runtime.platform === "ios" || maxTouchPoints > 0,
    };
  }

  const platform = platformFromUserAgent(navigator.userAgent, maxTouchPoints);
  return {
    platform,
    version: APP_VERSION,
    isNative: false,
    isTouch: maxTouchPoints > 0 || platform === "android" || platform === "ios",
  };
}

export function serializePlatformSnapshot(snapshot: PlatformSnapshot) {
  return `${snapshot.platform}|${snapshot.isNative ? "1" : "0"}|${snapshot.version}|${snapshot.isTouch ? "1" : "0"}`;
}

export function parsePlatformSnapshot(value: string): PlatformSnapshot {
  const [platform, native, version, touch] = value.split("|");
  return {
    platform: isUiPlatform(platform) ? platform : "web",
    isNative: native === "1",
    version: version || APP_VERSION,
    isTouch: touch === "1",
  };
}

/**
 * Runs before hydration so platform-specific CSS (backgrounds, safe areas,
 * typography and chrome offsets) is already active on the first paint.
 */
export const PLATFORM_BOOT_SCRIPT = `(function(){try{
var d=document.documentElement;
var valid=["android","ios","windows","macos","linux","web"];
var q=new URLSearchParams(location.search);
var qp=q.get("platform");
if(qp==="auto"){localStorage.removeItem("${PLATFORM_PREVIEW_KEY}");localStorage.removeItem("${PLATFORM_NATIVE_PREVIEW_KEY}");}
else if(qp&&valid.indexOf(qp)!==-1){localStorage.setItem("${PLATFORM_PREVIEW_KEY}",qp);}
if(q.has("native")){var qn=q.get("native");if(qn==="1"||qn==="0")localStorage.setItem("${PLATFORM_NATIVE_PREVIEW_KEY}",qn);}
var preview=null;try{preview=localStorage.getItem("${PLATFORM_PREVIEW_KEY}");}catch(e){}
var nativePreview=null;try{nativePreview=localStorage.getItem("${PLATFORM_NATIVE_PREVIEW_KEY}");}catch(e){}
var ua=navigator.userAgent||"";
var platform="web";var isNative="0";
var token=ua.match(/ReadItApp\\/([0-9]+(?:\\.[0-9]+)*)\\s+(Windows|macOS|Linux|Android|iOS)\\b/i);
var tokenPlatform="";
if(token){var t=token[2].toLowerCase();tokenPlatform=t==="windows"?"windows":t==="macos"?"macos":t==="linux"?"linux":t==="ios"?"ios":"android";}
if(preview&&valid.indexOf(preview)!==-1){
  platform=preview;
  if(tokenPlatform===preview){isNative="1";}
  else if(nativePreview==="1"){isNative="1";}
}else if(tokenPlatform){
  platform=tokenPlatform;isNative="1";
}else if(/Android/i.test(ua)){platform="android";}
else if(/iPhone|iPad|iPod/i.test(ua)){platform="ios";}
else if(/Macintosh/i.test(ua)&&(navigator.maxTouchPoints||0)>1){platform="ios";}
else if(/Windows/i.test(ua)){platform="windows";}
else if(/Mac OS X|Macintosh/i.test(ua)){platform="macos";}
else if(/Linux|X11|CrOS/i.test(ua)){platform="linux";}
d.dataset.readitPlatform=platform;
d.dataset.readitNative=isNative;
d.style.colorScheme="dark";
}catch(e){}})();`;
