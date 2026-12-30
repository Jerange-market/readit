import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import { Suspense } from "react";
import "./globals.css";
import "./platform.css";
import "./platform-android.css";
import "./platform-ios.css";
import "./platform-windows.css";
import "./platform-macos.css";
import "./platform-linux.css";
import "./platform-web.css";
import AppUpdateNotice from "./components/AppUpdateNotice";
import AuthGate from "./components/AuthGate";
import PreferenceSync from "./components/PreferenceSync";
import ToastHost from "./components/ToastHost";
import PlatformFrame from "./components/platform/PlatformFrame";
import { PlatformProvider } from "./components/platform/PlatformProvider";
import { PLATFORM_BOOT_SCRIPT } from "./lib/platform";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ReadIt",
  description: "Read books and discover stories from ReadIt creators.",
  manifest: "/site.webmanifest",
  appleWebApp: {
    capable: true,
    title: "ReadIt",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0f17",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-readit-platform="web"
      suppressHydrationWarning
      className="bg-[#0b0f17]"
    >
      <body className={`${inter.className} min-h-screen bg-[#0b0f17] text-slate-100 antialiased`}>
        <Script id="readit-platform-boot" strategy="beforeInteractive">
          {PLATFORM_BOOT_SCRIPT}
        </Script>
        <PlatformProvider>
          <PreferenceSync />
          <PlatformFrame>
            <Suspense fallback={<div className="min-h-[60vh]" />}>
              <AuthGate>{children}</AuthGate>
            </Suspense>
          </PlatformFrame>
          <AppUpdateNotice />
          <ToastHost />
        </PlatformProvider>
      </body>
    </html>
  );
}
