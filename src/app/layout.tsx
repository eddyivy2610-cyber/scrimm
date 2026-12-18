import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import localFont from "next/font/local";
import "katex/dist/katex.min.css";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

const ltAvocado = localFont({
  src: [
    {
      path: "../../public/LTAvocado-Regular.ttf",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/LTAvocado-Bold.ttf",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-avocado",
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
      className={`${ltAvocado.variable} ${poppins.variable} h-full antialiased`}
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
