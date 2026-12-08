import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Link from "next/link";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ReadIt",
  description: "Read the books behind the movies.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        {/* Global Navigation Bar */}
        <nav className="flex items-center justify-between p-6 bg-white border-b shadow-sm sticky top-0 z-50">
                  <div className="flex gap-6 font-medium text-gray-600 items-center">
            <Link href="/entertainment" className="hover:text-blue-600 transition">Entertainment</Link>
            <Link href="/education" className="hover:text-blue-600 transition">Education</Link>
            <Link href="/novels" className="hover:text-blue-600 transition">Novels</Link>
            
            {/* Add these two lines */}
            <div className="w-px h-6 bg-gray-300 mx-2"></div>
            <button className="text-gray-900 font-bold hover:text-blue-600 transition">Log in</button>
            <button className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition">Sign up</button>
          </div>
        </nav>

        {/* This renders whatever page you are on */}
        {children}
      </body>
    </html>
  );
}