"use client";

import Link from "next/link";
import React, { useMemo, useState } from "react";
import {
  getRankedLeaderboard,
  type LeaderboardTimeframe,
  type LeaderboardViewer,
} from "@/lib/leaderboard";

interface LeaderboardViewProps {
  viewer?: LeaderboardViewer | null;
  onStartTest?: () => void;
}

export function LeaderboardView({
  viewer = null,
  onStartTest,
}: LeaderboardViewProps) {
  const [timeframe, setTimeframe] = useState<LeaderboardTimeframe>("week");
  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");

  const entries = useMemo(() => {
    const list = getRankedLeaderboard(timeframe, viewer);
    const filtered =
      subjectFilter === "ALL"
        ? list
        : list
            .filter((e) => e.subjects.includes(subjectFilter))
            .map((e, idx) => ({ ...e, rank: idx + 1 }));

    // Guests get public top 5 view only (no user name included)
    return viewer ? filtered : filtered.slice(0, 5);
  }, [timeframe, subjectFilter, viewer]);

  const topThree = entries.slice(0, 3);
  const currentUser = viewer
    ? entries.find((e) => e.isCurrentUser) ?? null
    : null;

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Leaderboard</h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            {viewer
              ? "Top UTME mock scores and weekly study rankings"
              : "Top 5 UTME performers this period"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-white border border-gray-200 p-1">
            {(
              [
                { id: "week", label: "This Week" },
                { id: "month", label: "This Month" },
                { id: "all", label: "All Time" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTimeframe(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  timeframe === tab.id
                    ? "bg-[#2563eb] text-white"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by subject"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="bg-white border border-gray-200 rounded-full px-3.5 py-2 text-xs font-semibold text-gray-700 outline-none focus:border-[#2563eb] cursor-pointer"
          >
            <option value="ALL">All Combinations</option>
            <option value="MAT">Mathematics</option>
            <option value="PHY">Physics</option>
            <option value="CHM">Chemistry</option>
            <option value="BIO">Biology</option>
          </select>
        </div>
      </div>

      {/* Top 3 Podium Cards */}
      {topThree.length > 0 && (
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {topThree.map((entry) => {
            const isFirst = entry.rank === 1;
            return (
              <div
                key={entry.id}
                className={`rounded-2xl p-5 border transition-all ${
                  isFirst
                    ? "bg-gradient-to-br from-[#eff6ff] to-[#dbeafe] border-[#93c5fd] shadow-xs"
                    : "bg-white border-gray-200/80 shadow-2xs"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-extrabold ${
                      isFirst
                        ? "bg-[#2563eb] text-white"
                        : entry.rank === 2
                          ? "bg-slate-200 text-slate-800"
                          : "bg-blue-100 text-[#1d4ed8]"
                    }`}
                  >
                    #{entry.rank}
                  </span>
                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                    {entry.accuracy}% accuracy
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <div
                    className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                      isFirst
                        ? "bg-[#1e3a8a] text-white"
                        : "bg-[#eff6ff] text-[#1d4ed8]"
                    }`}
                  >
                    {entry.initials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-gray-900 truncate">
                      {entry.name}
                    </div>
                    <div className="text-[11px] text-gray-500">
                      {entry.subjects}
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-200/70 flex items-baseline justify-between">
                  <span className="text-xs text-gray-500">
                    {entry.testsCompleted} tests completed
                  </span>
                  <span className="text-lg font-extrabold text-gray-900 tabular-nums">
                    {entry.score}
                    <span className="text-xs font-semibold text-gray-500">
                      /400
                    </span>
                  </span>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Current User Highlight Banner (signed in only) */}
      {viewer ? (
        currentUser && (
          <section className="rounded-2xl bg-[#eff6ff] border border-[#bfdbfe] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#2563eb] text-white text-xs font-bold flex items-center justify-center">
                #{currentUser.rank}
              </div>
              <div>
                <div className="text-sm font-bold text-gray-900">
                  Your Current Standing
                </div>
                <div className="text-xs text-gray-600">
                  Best Score: {currentUser.score}/400 · {currentUser.accuracy}%
                  average accuracy
                </div>
              </div>
            </div>

            {onStartTest && (
              <button
                type="button"
                onClick={onStartTest}
                className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Take a Test to Climb →
              </button>
            )}
          </section>
        )
      ) : (
        <section className="rounded-2xl bg-[#eff6ff] border border-[#bfdbfe] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-gray-900">
              Want to see your rank on the leaderboard?
            </div>
            <div className="text-xs text-gray-600">
              Sign in or create a free account to compete and track your mock
              scores.
            </div>
          </div>
          <Link
            href="/auth"
            className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold transition-colors"
          >
            Login / Sign Up →
          </Link>
        </section>
      )}

      {/* Rankings Table */}
      <section className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50/70 text-[11px] uppercase tracking-wider text-gray-500">
                <th className="py-3 px-4 sm:px-6 font-semibold">Rank</th>
                <th className="py-3 px-4 font-semibold">Candidate</th>
                <th className="py-3 px-4 font-semibold hidden sm:table-cell">
                  Subjects
                </th>
                <th className="py-3 px-4 font-semibold">Accuracy</th>
                <th className="py-3 px-4 sm:px-6 font-semibold text-right">
                  UTME Score
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {entries.map((entry) => (
                <tr
                  key={entry.id}
                  className={
                    entry.isCurrentUser
                      ? "bg-[#eff6ff]/70 font-semibold"
                      : "hover:bg-gray-50/70"
                  }
                >
                  <td className="py-3.5 px-4 sm:px-6 font-bold text-gray-700 tabular-nums">
                    #{entry.rank}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                          entry.isCurrentUser
                            ? "bg-[#2563eb] text-white"
                            : "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {entry.initials}
                      </div>
                      <div>
                        <div className="text-gray-900 font-semibold">
                          {entry.name}
                        </div>
                        <div className="text-[11px] text-gray-500 sm:hidden">
                          {entry.subjects}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-gray-500 hidden sm:table-cell">
                    {entry.subjects}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700">
                      {entry.accuracy}%
                    </span>
                  </td>
                  <td className="py-3.5 px-4 sm:px-6 text-right font-extrabold text-gray-900 tabular-nums">
                    {entry.score} / 400
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
