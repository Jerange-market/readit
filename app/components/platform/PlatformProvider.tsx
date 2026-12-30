"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { APP_VERSION } from "../../lib/appUpdates";
import {
  detectClientPlatformSnapshot,
  parsePlatformSnapshot,
  PLATFORM_PREVIEW_KEY,
  serializePlatformSnapshot,
  type PlatformSnapshot,
  type UiPlatform,
} from "../../lib/platform";

export const PLATFORM_CHANGE_EVENT = "readit-platform-change";
const SIDEBAR_STORAGE_KEY = "readit-sidebar-collapsed";
const SIDEBAR_CHANGE_EVENT = "readit-sidebar-change";

function subscribeSidebar(listener: () => void) {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (event.key === SIDEBAR_STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(SIDEBAR_CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(SIDEBAR_CHANGE_EVENT, listener);
  };
}

function getSidebarSnapshot() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getSidebarServerSnapshot() {
  return false;
}

function writeSidebarCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // The layout still works if storage is unavailable.
  }
  window.dispatchEvent(new Event(SIDEBAR_CHANGE_EVENT));
}

type PlatformContextValue = PlatformSnapshot & {
  platform: UiPlatform;
  viewport: "compact" | "medium" | "expanded";
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
};

const PlatformContext = createContext<PlatformContextValue | null>(null);

function subscribePlatform(listener: () => void) {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === PLATFORM_PREVIEW_KEY
      || event.key === "readit-native-preview"
      || event.key === null
    ) {
      listener();
    }
  };
  const onLocale = () => listener();
  window.addEventListener("storage", onStorage);
  window.addEventListener(PLATFORM_CHANGE_EVENT, onLocale);
  window.addEventListener("popstate", onLocale);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(PLATFORM_CHANGE_EVENT, onLocale);
    window.removeEventListener("popstate", onLocale);
  };
}

function getPlatformServerSnapshot() {
  return serializePlatformSnapshot({
    platform: "web",
    version: APP_VERSION,
    isNative: false,
    isTouch: false,
  });
}

function getPlatformClientSnapshot() {
  return serializePlatformSnapshot(detectClientPlatformSnapshot());
}

function subscribeViewport(listener: () => void) {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("resize", listener);
  window.addEventListener("orientationchange", listener);
  return () => {
    window.removeEventListener("resize", listener);
    window.removeEventListener("orientationchange", listener);
  };
}

function getViewportSnapshot(): "compact" | "medium" | "expanded" {
  if (typeof window === "undefined") return "expanded";
  if (window.innerWidth < 720) return "compact";
  if (window.innerWidth < 1080) return "medium";
  return "expanded";
}

export function PlatformProvider({ children }: { children: ReactNode }) {
  const serialized = useSyncExternalStore(
    subscribePlatform,
    getPlatformClientSnapshot,
    getPlatformServerSnapshot,
  );
  const snapshot = useMemo(() => parsePlatformSnapshot(serialized), [serialized]);
  const viewport = useSyncExternalStore(
    subscribeViewport,
    getViewportSnapshot,
    () => "expanded" as const,
  );
  const sidebarCollapsed = useSyncExternalStore(
    subscribeSidebar,
    getSidebarSnapshot,
    getSidebarServerSnapshot,
  );

  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    writeSidebarCollapsed(collapsed);
  }, []);

  const toggleSidebar = useCallback(() => {
    writeSidebarCollapsed(!getSidebarSnapshot());
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    html.dataset.readitPlatform = snapshot.platform;
    html.dataset.readitNative = snapshot.isNative ? "1" : "0";
    html.dataset.readitTouch = snapshot.isTouch ? "1" : "0";
    html.style.colorScheme = "dark";
    document.body.dataset.readitPlatform = snapshot.platform;
  }, [snapshot.isNative, snapshot.isTouch, snapshot.platform]);

  useEffect(() => {
    if (!snapshot.isNative || (snapshot.platform !== "android" && snapshot.platform !== "ios")) return;
    type NativeStatusBar = {
      setStyle?: (options: { style: string }) => Promise<unknown> | undefined;
      setOverlaysWebView?: (options: { overlay: boolean }) => Promise<unknown> | undefined;
    };
    const capacitor = (window as unknown as {
      Capacitor?: { Plugins?: { StatusBar?: NativeStatusBar } };
    }).Capacitor;
    const statusBar = capacitor?.Plugins?.StatusBar;
    if (!statusBar) return;
    try {
      void statusBar.setStyle?.({ style: "LIGHT" })?.catch(() => undefined);
      void statusBar.setOverlaysWebView?.({ overlay: true })?.catch(() => undefined);
    } catch {
      // The CSS safe-area fallbacks keep edge-to-edge usable without the plugin.
    }
  }, [snapshot.isNative, snapshot.platform]);

  const value = useMemo<PlatformContextValue>(() => ({
    ...snapshot,
    viewport,
    sidebarCollapsed,
    toggleSidebar,
    setSidebarCollapsed,
  }), [sidebarCollapsed, setSidebarCollapsed, snapshot, toggleSidebar, viewport]);

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform() {
  const context = useContext(PlatformContext);
  if (!context) {
    throw new Error("usePlatform must be used inside PlatformProvider");
  }
  return context;
}
