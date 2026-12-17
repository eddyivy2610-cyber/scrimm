"use client";

import React from "react";
import type { SubjectScoreBreakdown } from "@/lib/exam-store";
import { formatDurationCompact } from "@/lib/leaderboard-shared";

export interface GradedAttemptSummary {
  id: string;
  mode: "mock" | "ranked";
  category: "subject" | "full_mock";
  subjects: string[];
  status: string;
  score: number;
  maxScore: number;
  percentage: number;
  timeTakenSeconds: number;
  subjectBreakdown: SubjectScoreBreakdown[];
  submittedAt: string | null;
  reviewAllowed: boolean;
}

interface ExamResultViewProps {
  result: GradedAttemptSummary;
  onReviewAnswers: () => void;
  onBackHome: () => void;
}

export function ExamResultView({
  result,
  onReviewAnswers,
  onBackHome,
}: ExamResultViewProps) {
  const isFullMock = result.category === "full_mock";

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-gray-900 py-8 px-4 sm:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <section className="bg-white border border-gray-200/80 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#eff6ff] text-[#1d4ed8] text-xs font-bold">
                {result.status === "auto_submitted"
                  ? "Auto-Submitted (Time Expired)"
                  : "Submitted"}
              </span>
              <h1 className="text-2xl font-extrabold text-gray-900 mt-2">
                {result.mode === "ranked"
                  ? "Ranked Examination Result"
                  : "Mock Examination Result"}
              </h1>
              <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
                {result.subjects.join(" · ")} · Completed in{" "}
                {formatDurationCompact(result.timeTakenSeconds)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#eff6ff] border border-[#bfdbfe] px-5 py-3 text-right">
              <div className="text-[11px] font-semibold text-[#1d4ed8]">
                {isFullMock ? "Total UTME Score" : "Score"}
              </div>
              <div className="text-3xl font-extrabold text-gray-900 tabular-nums">
                {isFullMock
                  ? `${result.score}/${result.maxScore}`
                  : `${result.percentage}%`}
              </div>
              {isFullMock && (
                <div className="text-xs font-semibold text-gray-600">
                  {result.percentage}% overall
                </div>
              )}
            </div>
          </div>

          {/* Per-Subject Breakdown */}
          {result.subjectBreakdown.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-sm font-bold text-gray-900">
                Per-Subject Breakdown
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {result.subjectBreakdown.map((item) => (
                  <div
                    key={item.subject}
                    className="rounded-xl border border-gray-200 p-4 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-gray-900">
                        {item.subject}
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">
                        {item.correct} of {item.total} correct
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-extrabold text-[#1d4ed8] tabular-nums">
                        {item.scoreOutOf100}
                        <span className="text-xs font-semibold text-gray-500">
                          /100
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!result.reviewAllowed && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
              Answer review and AI explanations will unlock once this ranked
              examination closes.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={onBackHome}
              className="px-5 py-2.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-sm font-semibold text-gray-800 cursor-pointer"
            >
              ← Back to Dashboard
            </button>

            {result.reviewAllowed && (
              <button
                type="button"
                onClick={onReviewAnswers}
                className="px-6 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer"
              >
                Review Answers &amp; Explanations →
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
