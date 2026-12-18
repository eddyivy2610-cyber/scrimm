import Link from "next/link";
import React from "react";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";

export default function LeaderboardPage() {
  return (
    <div className="min-h-screen bg-[#f5f6f8] text-gray-900">
      <header className="bg-white border-b border-gray-200/80 px-4 sm:px-8 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <ScrimmLogoMark size="md" />
            <span className="text-xl font-extrabold tracking-tight text-gray-900 leading-none">
              scrimm
              <sub className="text-[#2563eb] text-xs font-extrabold ml-0.5">
                edu
              </sub>
            </span>
          </Link>

          <Link
            href="/"
            className="px-4 py-2 rounded-full bg-[#eff6ff] hover:bg-[#dbeafe] text-xs font-bold text-[#1d4ed8] transition-colors"
          >
            ← Back to Home
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-8 py-10">
        <section className="bg-white border border-gray-200/80 rounded-3xl p-8 sm:p-12 text-center space-y-4 shadow-2xs">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-[#eff6ff] border border-[#bfdbfe] text-[#2563eb] flex items-center justify-center">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="w-7 h-7"
            >
              <path
                d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
            Coming Soon
          </span>
          <h1 className="text-2xl font-extrabold text-gray-900">
            Leaderboards &amp; Ranked Exams
          </h1>
          <p className="text-sm text-gray-600 max-w-md mx-auto leading-relaxed">
            Weekly Ranked Exams, Official &amp; Personal Best boards, and live
            competition tracking are coming soon. Return to your dashboard to
            take timed mock exams in the meantime.
          </p>
          <div className="pt-2">
            <Link
              href="/"
              className="inline-block px-5 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors"
            >
              ← Return to Dashboard
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
