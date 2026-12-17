"use client";

import Link from "next/link";
import React, { useEffect, useState } from "react";
import { NextRankedExamCountdown } from "@/components/NextRankedExamCountdown";
import {
  formatDurationCompact,
  type LeaderboardBoard,
  type LeaderboardPeriod,
  type LeaderboardResponse,
} from "@/lib/leaderboard-shared";
import type { ExamCategory } from "@/models/RankedExam";

interface LeaderboardViewProps {
  isAuthenticated?: boolean;
  availableSubjects?: string[];
  onStartTest?: () => void;
}

export function LeaderboardView({
  isAuthenticated = false,
  availableSubjects = ["English", "Mathematics", "Physics", "Chemistry", "Biology"],
  onStartTest,
}: LeaderboardViewProps) {
  const [board, setBoard] = useState<LeaderboardBoard>("official");
  const [category, setCategory] = useState<ExamCategory>("full_mock");
  const [period, setPeriod] = useState<LeaderboardPeriod>("weekly");
  const [subject, setSubject] = useState<string>("all");

  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const requestKey = `${board}|${category}|${period}|${subject}|${reloadTick}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      board,
      category,
      period,
    });
    if (category === "subject" && subject !== "all") {
      params.set("subject", subject);
    }

    fetch(`/api/leaderboard?${params.toString()}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const json = (await res.json()) as LeaderboardResponse & {
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error ?? "Unable to load leaderboard.");
          setData(null);
        } else {
          setError(null);
          setData(json);
        }
        setLoadedKey(requestKey);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Network error while loading leaderboard. Please try again.");
        setData(null);
        setLoadedKey(requestKey);
      });

    return () => {
      cancelled = true;
    };
  }, [board, category, period, subject, requestKey]);

  const entries = data?.entries ?? [];
  const currentUserEntry = data?.currentUserEntry ?? null;
  const userOutsideTopList =
    currentUserEntry !== null &&
    !entries.some((e) => e.userId === currentUserEntry.userId);

  const formatScore = (row: {
    score: number;
    maxScore: number;
    percentage: number;
  }) => {
    if (period === "all_time" || category === "subject") {
      return `${row.percentage}%`;
    }
    return `${row.score}/${row.maxScore}`;
  };

  return (
    <div className="space-y-6">
      {/* Header & Board Selector */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Leaderboard</h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            {board === "official"
              ? "Official rankings from first started ranked examination attempts."
              : "Personal Best rankings from highest eligible timed test scores."}
          </p>
        </div>

        {/* Official / Personal Best Selector */}
        <div className="inline-flex rounded-full bg-white border border-gray-200 p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setBoard("official")}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              board === "official"
                ? "bg-[#2563eb] text-white"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Official
          </button>
          <button
            type="button"
            onClick={() => setBoard("personal_best")}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              board === "personal_best"
                ? "bg-[#2563eb] text-white"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Personal Best
          </button>
        </div>
      </div>

      {/* Next Ranked Exam Countdown */}
      <NextRankedExamCountdown variant="banner" />

      {/* Filters Row: Category (Full Mock / Subject), Period (Weekly / All-Time), Subject Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200/80 rounded-2xl p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-[#f3f4f6] p-1">
            <button
              type="button"
              onClick={() => setCategory("full_mock")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                category === "full_mock"
                  ? "bg-white text-[#1d4ed8] shadow-2xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Full Mock
            </button>
            <button
              type="button"
              onClick={() => setCategory("subject")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                category === "subject"
                  ? "bg-white text-[#1d4ed8] shadow-2xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Subject
            </button>
          </div>

          {category === "subject" && (
            <select
              aria-label="Filter by subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="bg-white border border-gray-200 rounded-full px-3.5 py-1.5 text-xs font-semibold text-gray-700 outline-none focus:border-[#2563eb] cursor-pointer"
            >
              <option value="all">All Subjects</option>
              {availableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="inline-flex rounded-full bg-[#f3f4f6] p-1">
          <button
            type="button"
            onClick={() => setPeriod("weekly")}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              period === "weekly"
                ? "bg-[#2563eb] text-white"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Weekly
          </button>
          <button
            type="button"
            onClick={() => setPeriod("all_time")}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              period === "all_time"
                ? "bg-[#2563eb] text-white"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            All-Time
          </button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="h-20 rounded-2xl bg-white border border-gray-200/80 p-4 animate-pulse" />
          <div className="bg-white border border-gray-200/80 rounded-2xl p-4 space-y-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-10 rounded-xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="bg-white border border-red-200 rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            className="px-4 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loaded Content */}
      {!loading && !error && (
        <>
          {/* Current User Standing (if signed in and ranked, especially outside Top 50) */}
          {isAuthenticated ? (
            currentUserEntry && (
              <section className="rounded-2xl bg-[#eff6ff] border border-[#bfdbfe] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#2563eb] text-white text-xs font-bold flex items-center justify-center">
                    #{currentUserEntry.rank}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-gray-900">
                      Your Current Standing
                      {userOutsideTopList ? " (Outside Top 50)" : ""}
                    </div>
                    <div className="text-xs text-gray-600">
                      Score: {formatScore(currentUserEntry)} · Time:{" "}
                      {formatDurationCompact(currentUserEntry.timeTakenSeconds)}{" "}
                      · {currentUserEntry.attemptsCount}{" "}
                      {board === "official" ? "exams" : "attempts"}
                    </div>
                  </div>
                </div>
                {onStartTest && (
                  <button
                    type="button"
                    onClick={onStartTest}
                    className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    Take a Test →
                  </button>
                )}
              </section>
            )
          ) : (
            <section className="rounded-2xl bg-[#eff6ff] border border-[#bfdbfe] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-gray-900">
                  Public Top 5 Preview
                </div>
                <div className="text-xs text-gray-600">
                  Sign in or create a free account to compete and view the full
                  Top 50 leaderboard.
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

          {/* Empty State — never fabricate fake rankings */}
          {entries.length === 0 ? (
            <section className="bg-white border border-gray-200/80 rounded-2xl p-8 sm:p-10 text-center space-y-3 shadow-2xs">
              <div className="mx-auto w-12 h-12 rounded-full bg-[#eff6ff] text-[#2563eb] flex items-center justify-center">
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="w-6 h-6"
                >
                  <path d="M18 4h-2V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v1H6a2 2 0 0 0-2 2v2a4 4 0 0 0 4 4h.2A5 5 0 0 0 11 14.9V18H8v2h8v-2h-3v-3.1A5 5 0 0 0 15.8 12h.2a4 4 0 0 0 4-4V6a2 2 0 0 0-2-2ZM6 8V6h2v4a2 2 0 0 1-2-2Zm12 0a2 2 0 0 1-2 2V6h2v2Z" />
                </svg>
              </div>
              <h2 className="text-base font-extrabold text-gray-900">
                No rankings available yet
              </h2>
              <p className="text-xs sm:text-sm text-gray-500 max-w-md mx-auto">
                {period === "all_time"
                  ? "All-Time rankings require at least 3 distinct completed examinations. Complete timed exams to qualify."
                  : "Be among the first to complete this week's examination."}
              </p>
              {onStartTest && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={onStartTest}
                    className="px-5 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold cursor-pointer"
                  >
                    Start a Mock Exam →
                  </button>
                </div>
              )}
            </section>
          ) : (
            <section className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gray-100 bg-gray-50/70 text-[11px] uppercase tracking-wider text-gray-500">
                      <th className="py-3 px-4 sm:px-6 font-semibold">Rank</th>
                      <th className="py-3 px-4 font-semibold">Candidate</th>
                      <th className="py-3 px-4 font-semibold">Time Taken</th>
                      <th className="py-3 px-4 font-semibold">
                        {board === "official" ? "Exams" : "Attempts"}
                      </th>
                      <th className="py-3 px-4 sm:px-6 font-semibold text-right">
                        Score
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-sm">
                    {entries.map((entry) => (
                      <tr
                        key={entry.userId}
                        className={
                          entry.isCurrentUser
                            ? "bg-[#eff6ff]/80 font-semibold"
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
                            <span className="text-gray-900 font-semibold">
                              {entry.displayName}
                              {entry.isCurrentUser ? " (You)" : ""}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-gray-600 tabular-nums">
                          {formatDurationCompact(entry.timeTakenSeconds)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-gray-600 tabular-nums">
                          {entry.attemptsCount}
                        </td>
                        <td className="py-3.5 px-4 sm:px-6 text-right font-extrabold text-gray-900 tabular-nums">
                          {formatScore(entry)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
