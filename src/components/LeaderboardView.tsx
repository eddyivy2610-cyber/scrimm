"use client";

import Link from "next/link";
import React, { useEffect, useState } from "react";
import {
  LeaderboardEmptyIllustration,
  LeaderboardHeroIllustration,
  RankMedalBadge,
} from "@/components/LeaderboardIllustrations";
import { NextRankedExamCountdown } from "@/components/NextRankedExamCountdown";
import { LeaderboardTableSkeleton } from "@/components/Skeletons";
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
    if (subject !== "all") {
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
    if (period === "all_time" || category === "subject" || subject !== "all") {
      return `${row.percentage}%`;
    }
    return `${row.score}/${row.maxScore}`;
  };

  return (
    <div className="space-y-6">
      {/* Hero Header & Board Selector with Illustration */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#eff6ff] via-white to-[#dbeafe]/60 border border-[#bfdbfe]/80 p-5 sm:p-7 shadow-2xs animate-fade-up">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-3 max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/90 border border-[#bfdbfe] text-[11px] font-bold text-[#1d4ed8]">
              <span className="w-2 h-2 rounded-full bg-[#2563eb]" />
              {board === "official" ? "Official Ranked Standings" : "Personal Best Records"}
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
                Leaderboard
              </h1>
              <p className="text-xs sm:text-sm text-gray-600 mt-1">
                {board === "official"
                  ? "Official rankings from first started ranked examination attempts."
                  : "Personal Best rankings from highest eligible timed test scores."}
              </p>
            </div>

            {/* Sliding Official / Personal Best Selector */}
            <div className="relative inline-grid grid-cols-2 rounded-full bg-white border border-gray-200 p-1 shadow-2xs w-64">
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#2563eb] shadow-2xs transition-transform duration-300 ease-out ${
                  board === "personal_best" ? "translate-x-full" : "translate-x-0"
                }`}
              />
              <button
                type="button"
                onClick={() => setBoard("official")}
                className={`relative z-10 py-1.5 rounded-full text-xs font-bold transition-colors duration-200 cursor-pointer ${
                  board === "official"
                    ? "text-white"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Official
              </button>
              <button
                type="button"
                onClick={() => setBoard("personal_best")}
                className={`relative z-10 py-1.5 rounded-full text-xs font-bold transition-colors duration-200 cursor-pointer ${
                  board === "personal_best"
                    ? "text-white"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Personal Best
              </button>
            </div>
          </div>

          <div className="hidden sm:flex items-center justify-end shrink-0">
            <LeaderboardHeroIllustration className="w-44 h-32" />
          </div>
        </div>
      </section>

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

          <select
            aria-label="Filter by subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="bg-white border border-gray-200 rounded-full px-3.5 py-1.5 text-xs font-semibold text-gray-700 outline-none focus:border-[#2563eb] cursor-pointer"
          >
            <option value="all">
              {category === "full_mock" ? "Overall Aggregate (/400)" : "All Subjects"}
            </option>
            {availableSubjects.map((s) => (
              <option key={s} value={s}>
                {s} Ranking
              </option>
            ))}
          </select>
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

      {/* Provisional Rankings Notice */}
      {!loading && data?.isProvisional && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200/90 px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-amber-900">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-[11px] font-bold shrink-0">
            Provisional
          </span>
          <span className="font-medium">
            {data.provisionalNotice ||
              "Provisional rankings — scores are under review until competition results are finalized."}
          </span>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && <LeaderboardTableSkeleton />}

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
            <section className="bg-white border border-gray-200/80 rounded-2xl p-8 sm:p-10 text-center space-y-4 shadow-2xs animate-fade-up">
              <LeaderboardEmptyIllustration className="w-52 h-40 mx-auto" />
              <div className="space-y-1.5">
                <h2 className="text-base sm:text-lg font-extrabold text-gray-900">
                  No rankings available yet
                </h2>
                <p className="text-xs sm:text-sm text-gray-500 max-w-md mx-auto">
                  {period === "all_time"
                    ? "All-Time rankings require at least 3 distinct completed examinations. Complete timed exams to qualify."
                    : "Be among the first to complete this week's examination and claim the #1 podium spot."}
                </p>
              </div>
              {onStartTest && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={onStartTest}
                    className="pressable px-5 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold cursor-pointer shadow-xs"
                  >
                    Start a Mock Exam →
                  </button>
                </div>
              )}
            </section>
          ) : (
            <div className="space-y-5 animate-fade-up">
              {/* Top 3 Podium Cards (rendered only from real entries) */}
              {entries.length >= 2 && (
                <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
                  {[entries[1], entries[0], entries[2]].map((podiumEntry, idx) => {
                    if (!podiumEntry) {
                      return <div key={`empty-${idx}`} className="hidden sm:block" />;
                    }
                    const isFirst = podiumEntry.rank === 1;
                    return (
                      <div
                        key={podiumEntry.userId}
                        className={`rounded-2xl border p-4 text-center transition-transform duration-200 hover:-translate-y-0.5 ${
                          isFirst
                            ? "bg-gradient-to-b from-[#eff6ff] to-white border-[#93c5fd] shadow-sm sm:py-6 order-first sm:order-none"
                            : "bg-white border-gray-200/80 shadow-2xs"
                        }`}
                      >
                        <div className="flex justify-center mb-2">
                          <RankMedalBadge rank={podiumEntry.rank} />
                        </div>
                        <div
                          className={`mx-auto rounded-full font-extrabold flex items-center justify-center mb-2 ${
                            isFirst
                              ? "w-12 h-12 text-sm bg-[#2563eb] text-white ring-4 ring-[#dbeafe]"
                              : "w-10 h-10 text-xs bg-gray-100 text-gray-700"
                          }`}
                        >
                          {podiumEntry.initials}
                        </div>
                        <div className="text-sm font-extrabold text-gray-900 truncate">
                          {podiumEntry.displayName}
                          {podiumEntry.isCurrentUser ? " (You)" : ""}
                        </div>
                        <div className="text-lg font-extrabold text-[#1d4ed8] tabular-nums mt-0.5">
                          {formatScore(podiumEntry)}
                        </div>
                        <div className="text-[11px] text-gray-500 tabular-nums mt-0.5">
                          {formatDurationCompact(podiumEntry.timeTakenSeconds)} ·{" "}
                          {podiumEntry.attemptsCount}{" "}
                          {board === "official" ? "exams" : "attempts"}
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}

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
                          className={`transition-colors duration-150 ${
                            entry.isCurrentUser
                              ? "bg-[#eff6ff]/80 font-semibold"
                              : "hover:bg-gray-50/80"
                          }`}
                        >
                          <td className="py-3.5 px-4 sm:px-6">
                            <RankMedalBadge rank={entry.rank} />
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
            </div>
          )}
        </>
      )}
    </div>
  );
}
