"use client";

import { usePathname } from "next/navigation";
import { isAuthPath, isReaderPath } from "../lib/platform";
import { usePlatform } from "./platform/PlatformProvider";
import { useReaditNavigation } from "./platform/useReaditNavigation";
import AndroidNavigation from "./platform/navigation/AndroidNavigation";
import IosNavigation from "./platform/navigation/IosNavigation";
import WindowsNavigation from "./platform/navigation/WindowsNavigation";
import MacosNavigation from "./platform/navigation/MacosNavigation";
import LinuxNavigation from "./platform/navigation/LinuxNavigation";
import WebNavigation from "./platform/navigation/WebNavigation";

/**
 * Shared navigation behaviour, platform-specific presentation.
 * Android, iOS, Windows, macOS, Linux and the web fallback each render their
 * own shell instead of resizing a single universal navigation bar.
 */
export default function Navigation() {
  const pathname = usePathname();
  const { platform } = usePlatform();
  const state = useReaditNavigation();

  if (isAuthPath(pathname) || isReaderPath(pathname)) return null;

  switch (platform) {
    case "android":
      return <AndroidNavigation state={state} />;
    case "ios":
      return <IosNavigation state={state} />;
    case "windows":
      return <WindowsNavigation state={state} />;
    case "macos":
      return <MacosNavigation state={state} />;
    case "linux":
      return <LinuxNavigation state={state} />;
    default:
      return <WebNavigation state={state} />;
  }
}
