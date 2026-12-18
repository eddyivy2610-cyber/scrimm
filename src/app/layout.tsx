import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

export const metadata: Metadata = {
  title: "scrimm edu — JAMB UTME CBT Practice",
  description: "JAMB UTME Computer-Based Test practice and mock exam platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geist.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body
        className="min-h-full bg-white text-gray-900 font-sans"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
