import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import Navigation from "./components/Navigation";
import PreferenceSync from "./components/PreferenceSync";
import ToastHost from "./components/ToastHost";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ReadIt",
  description: "Read books and discover stories from ReadIt creators.",
  icons: {
    icon: "/readit-logo-v2.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="bg-[#060f1e]">
      <body className={`${inter.className} min-h-screen bg-[#060f1e] text-slate-100 antialiased`}>
        <Suspense fallback={null}>
          <Navigation />
        </Suspense>
        <PreferenceSync />
        {children}
        <ToastHost />
      </body>
    </html>
  );
}