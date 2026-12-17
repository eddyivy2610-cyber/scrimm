"use client";

import React, { useMemo, useState } from "react";

type Timeframe = "week" | "month" | "all";

interface LeaderboardEntry {
  id: string;
  name: string;
  initials: string;
  subjects: string;
  accuracy: number;
  score: number;
  testsCompleted: number;
  isCurrentUser?: boolean;
}

const LEADERBOARD_DATA: Record<Timeframe, LeaderboardEntry[]> = {
  week: [
    {
      id: "1",
      name: "Chidinma Okafor",
      initials: "CO",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 94,
      score: 368,
      testsCompleted: 14,
    },
    {
      id: "2",
      name: "Ibrahim Musa",
      initials: "IM",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 91,
      score: 354,
      testsCompleted: 12,
    },
    {
      id: "3",
      name: "Toluwani Adeyemi",
      initials: "TA",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 89,
      score: 342,
      testsCompleted: 11,
    },
    {
      id: "4",
      name: "Amina Bello",
      initials: "AB",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 86,
      score: 329,
      testsCompleted: 9,
    },
    {
      id: "5",
      name: "You (LJ)",
      initials: "LJ",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 85,
      score: 320,
      testsCompleted: 8,
      isCurrentUser: true,
    },
    {
      id: "6",
      name: "Samuel Eze",
      initials: "SE",
      subjects: "ENG · MAT · PHY · BIO",
      accuracy: 81,
      score: 306,
      testsCompleted: 7,
    },
    {
      id: "7",
      name: "Zainab Yusuf",
      initials: "ZY",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 78,
      score: 294,
      testsCompleted: 6,
    },
  ],
  month: [
    {
      id: "2",
      name: "Ibrahim Musa",
      initials: "IM",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 93,
      score: 372,
      testsCompleted: 29,
    },
    {
      id: "1",
      name: "Chidinma Okafor",
      initials: "CO",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 92,
      score: 365,
      testsCompleted: 26,
    },
    {
      id: "3",
      name: "Toluwani Adeyemi",
      initials: "TA",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 88,
      score: 348,
      testsCompleted: 23,
    },
    {
      id: "5",
      name: "You (LJ)",
      initials: "LJ",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 85,
      score: 331,
      testsCompleted: 19,
      isCurrentUser: true,
    },
    {
      id: "4",
      name: "Amina Bello",
      initials: "AB",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 84,
      score: 324,
      testsCompleted: 18,
    },
    {
      id: "6",
      name: "Samuel Eze",
      initials: "SE",
      subjects: "ENG · MAT · PHY · BIO",
      accuracy: 80,
      score: 310,
      testsCompleted: 15,
    },
  ],
  all: [
    {
      id: "1",
      name: "Chidinma Okafor",
      initials: "CO",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 95,
      score: 381,
      testsCompleted: 54,
    },
    {
      id: "2",
      name: "Ibrahim Musa",
      initials: "IM",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 93,
      score: 374,
      testsCompleted: 49,
    },
    {
      id: "4",
      name: "Amina Bello",
      initials: "AB",
      subjects: "ENG · BIO · CHM · PHY",
      accuracy: 90,
      score: 356,
      testsCompleted: 42,
    },
    {
      id: "3",
      name: "Toluwani Adeyemi",
      initials: "TA",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 88,
      score: 344,
      testsCompleted: 38,
    },
    {
      id: "5",
      name: "You (LJ)",
      initials: "LJ",
      subjects: "ENG · MAT · PHY · CHM",
      accuracy: 85,
      score: 334,
      testsCompleted: 28,
      isCurrentUser: true,
    },
    {
      id: "6",
      name: "Samuel Eze",
      initials: "SE",
      subjects: "ENG · MAT · PHY · BIO",
      accuracy: 82,
      score: 318,
      testsCompleted: 24,
    },
  ],
};

interface LeaderboardViewProps {
  onStartTest?: () => void;
}

export function LeaderboardView({ onStartTest }: LeaderboardViewProps) {
  const [timeframe, setTimeframe] = useState<Timeframe>("week");
  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");

  const entries = useMemo(() => {
    const list = LEADERBOARD_DATA[timeframe];
    if (subjectFilter === "ALL") return list;
    return list.filter((e) => e.subjects.includes(subjectFilter));
  }, [timeframe, subjectFilter]);

  const topThree = entries.slice(0, 3);
  const currentUserIndex = entries.findIndex((e) => e.isCurrentUser);
  const currentUser = currentUserIndex >= 0 ? entries[currentUserIndex] : null;

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Leaderboard</h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Top UTME mock scores and weekly study rankings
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
          {topThree.map((entry, idx) => {
            const rank = idx + 1;
            const isFirst = rank === 1;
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
                        : rank === 2
                          ? "bg-slate-200 text-slate-800"
                          : "bg-blue-100 text-[#1d4ed8]"
                    }`}
                  >
                    #{rank}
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

      {/* Current User Highlight Banner */}
      {currentUser && (
        <section className="rounded-2xl bg-[#eff6ff] border border-[#bfdbfe] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#2563eb] text-white text-xs font-bold flex items-center justify-center">
              #{currentUserIndex + 1}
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
      )}

      {/* Full Rankings Table */}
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
              {entries.map((entry, idx) => (
                <tr
                  key={entry.id}
                  className={
                    entry.isCurrentUser
                      ? "bg-[#eff6ff]/70 font-semibold"
                      : "hover:bg-gray-50/70"
                  }
                >
                  <td className="py-3.5 px-4 sm:px-6 font-bold text-gray-700 tabular-nums">
                    #{idx + 1}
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
