import Link from "next/link";
import React, { Suspense } from "react";
import { connection } from "next/server";
import { LeaderboardView } from "@/components/LeaderboardView";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";
import { getAuthenticatedUser } from "@/lib/auth-guard";

async function LeaderboardLoader() {
  await connection();
  const user = await getAuthenticatedUser();
  return <LeaderboardView isAuthenticated={Boolean(user)} />;
}

export default function LeaderboardPage() {
  return (
    <div className="min-h-screen bg-[#f5f6f8] text-gray-900">
      <header className="bg-white border-b border-gray-200/80 px-4 sm:px-8 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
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
