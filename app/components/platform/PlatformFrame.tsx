"use client";

import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Navigation from "../Navigation";
import BrandMark from "./BrandMark";
import { usePlatform } from "./PlatformProvider";
import { isAuthPath, isReaderPath } from "../../lib/platform";

type DesktopAction = {
  type?: string;
  path?: string;
};

function DesktopChrome({ platform, immersive }: { platform: string; immersive: boolean }) {
  const { isNative } = usePlatform();
  if (!isNative) return null;
  if (platform === "windows") {
    return (
      <div className="desktop-titlebar windows-desktop-titlebar" aria-hidden="true">
        <div className="desktop-titlebar-brand">
          <span className="desktop-titlebar-mark">R</span>
          <span>ReadIt</span>
        </div>
        <div className="desktop-titlebar-drag" />
        <span className="desktop-titlebar-caption">Read books. Discover stories.</span>
      </div>
    );
  }
  if (platform === "macos" && immersive) {
    return <div className="desktop-drag-region mac-desktop-drag" aria-hidden="true" />;
  }
  return null;
}

function PlatformBootFallback() {
  return (
    <div className="platform-boot" role="status" aria-label="Loading ReadIt">
      <BrandMark compact />
      <span className="platform-boot-bar" aria-hidden="true" />
    </div>
  );
}

export default function PlatformFrame({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={(
        <div className="platform-app platform-web">
          <PlatformBootFallback />
        </div>
      )}
    >
      <PlatformFrameInner>{children}</PlatformFrameInner>
    </Suspense>
  );
}

function PlatformFrameInner({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    platform,
    isNative,
    viewport,
    sidebarCollapsed,
    toggleSidebar,
  } = usePlatform();
  const stageRef = useRef<HTMLDivElement>(null);
  const authRoute = isAuthPath(pathname);
  const readerRoute = isReaderPath(pathname);
  const immersive = authRoute || readerRoute;

  useEffect(() => {
    if (immersive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(
        target
        && (target.tagName === "INPUT"
          || target.tagName === "TEXTAREA"
          || target.tagName === "SELECT"
          || target.isContentEditable),
      );
      const mod = platform === "macos" ? event.metaKey : event.ctrlKey;
      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        router.push("/search");
        return;
      }
      if (mod && event.key === ",") {
        event.preventDefault();
        router.push("/settings");
        return;
      }
      if (mod && event.key.toLowerCase() === "b") {
        maybeToggleSidebar(platform, event, toggleSidebar);
        return;
      }
      if (platform === "macos" && mod && event.key.toLowerCase() === "n") {
        event.preventDefault();
        router.push("/studio");
        return;
      }
      if (!typing && isNative && platform === "windows" && event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        router.back();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [immersive, isNative, platform, router, toggleSidebar]);

  useEffect(() => {
    const onAction = (event: Event) => {
      const action = (event as CustomEvent<DesktopAction>).detail;
      if (!action || typeof action !== "object") return;
      if (action.type === "navigate" && typeof action.path === "string" && action.path.startsWith("/")) {
        router.push(action.path);
      } else if (action.type === "toggle-sidebar") {
        toggleSidebar();
      } else if (action.type === "back") {
        router.back();
      } else if (action.type === "forward") {
        router.forward();
      }
    };
    window.addEventListener("readit-desktop-action", onAction);
    const bridge = window.readitDesktop;
    const unsubscribe = bridge?.onMenuAction?.((action) => {
      window.dispatchEvent(new CustomEvent("readit-desktop-action", { detail: action }));
    });
    return () => {
      window.removeEventListener("readit-desktop-action", onAction);
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [router, toggleSidebar]);

  useEffect(() => {
    if (platform !== "ios" || immersive) return;
    let tracking = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    const content = () => stageRef.current?.querySelector<HTMLElement>(".platform-page-content") ?? null;
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (touch.clientX > 26) return;
      tracking = true;
      startX = touch.clientX;
      startY = touch.clientY;
      lastX = startX;
    };
    const onMove = (event: TouchEvent) => {
      if (!tracking || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - startX;
      const dy = Math.abs(touch.clientY - startY);
      if (dx <= 0 || dy > 70) return;
      lastX = touch.clientX;
      const el = content();
      if (el) {
        el.classList.add("ios-swiping-back");
        el.style.setProperty("--ios-swipe-x", `${Math.min(dx * 0.85, 180)}px`);
      }
    };
    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      const el = content();
      const moved = lastX - startX;
      if (el) {
        el.classList.remove("ios-swiping-back");
        el.style.removeProperty("--ios-swipe-x");
      }
      if (moved > 82 && window.history.length > 1) router.back();
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [immersive, platform, router]);

  return (
    <div
      className={[
        "platform-app",
        `platform-${platform}`,
        `platform-viewport-${viewport}`,
        isNative ? "platform-native" : "platform-browser",
        authRoute ? "platform-auth-route" : "",
        readerRoute ? "platform-reader-route" : "",
        immersive ? "platform-immersive" : "",
        sidebarCollapsed ? "platform-sidebar-collapsed" : "",
      ].filter(Boolean).join(" ")}
      data-platform={platform}
      data-native={isNative ? "true" : "false"}
    >
      <DesktopChrome platform={platform} immersive={immersive} />
      {!immersive && (
        <Suspense fallback={null}>
          <Navigation />
        </Suspense>
      )}
      <div ref={stageRef} className="platform-stage">
        <Suspense fallback={<PlatformBootFallback />}>
          <div key={`${platform}:${pathname}`} className="platform-page-content is-entering">{children}</div>
        </Suspense>
      </div>
    </div>
  );
}

function maybeToggleSidebar(platform: string, event: KeyboardEvent, toggleSidebar: () => void) {
  if (platform !== "windows" && platform !== "macos" && platform !== "linux") return;
  event.preventDefault();
  toggleSidebar();
}
