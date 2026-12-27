import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import AppUpdateNotice from "./components/AppUpdateNotice";
import AuthGate from "./components/AuthGate";
import Navigation from "./components/Navigation";
import PreferenceSync from "./components/PreferenceSync";
import ToastHost from "./components/ToastHost";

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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="bg-[#0b0f17]">
      <body className={`${inter.className} min-h-screen bg-[#0b0f17] text-slate-100 antialiased`}>
        <Suspense fallback={null}>
          <Navigation />
        </Suspense>
        <PreferenceSync />
        <Suspense fallback={<div className="min-h-[60vh]" />}>
          <AuthGate>{children}</AuthGate>
        </Suspense>
        <AppUpdateNotice />
        <ToastHost />
      </body>
    </html>
  );
}