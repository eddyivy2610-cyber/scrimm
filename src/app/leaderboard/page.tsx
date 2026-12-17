import Link from "next/link";
import React, { Suspense } from "react";
import { connection } from "next/server";
import { LeaderboardView } from "@/components/LeaderboardView";
import { getSessionPayload } from "@/lib/auth";
import { findUserById } from "@/lib/user-store";

async function LeaderboardLoader() {
  await connection();
  const session = await getSessionPayload();
  const user = session ? await findUserById(session.userId) : null;

  return (
    <LeaderboardView
      viewer={
        user
          ? {
              id: user.id,
              displayName: user.displayName,
              subjects: user.subjectCombination,
              targetScore: user.targetScore,
              leaderboardOptOut: user.leaderboardOptOut,
            }
          : null
      }
    />
  );
}

export default function LeaderboardPage() {
  return (
    <div className="min-h-screen bg-[#f5f6f8] text-gray-900">
      <header className="bg-white border-b border-gray-200/80 px-4 sm:px-8 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#2563eb] flex items-center justify-center shadow-xs">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.2"
                className="w-5 h-5"
              >
                <circle cx="12" cy="12" r="7" />
                <path
                  d="M12 8v4l2.5 2.5M12 2v3M12 19v3M2 12h3M19 12h3"
                  strokeLinecap="round"
                />
              </svg>
            </div>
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

      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-6">
        <Suspense
          fallback={
            <div className="p-8 text-center text-sm text-gray-500">
              Loading leaderboard...
            </div>
          }
        >
          <LeaderboardLoader />
        </Suspense>
      </main>
    </div>
  );
}
