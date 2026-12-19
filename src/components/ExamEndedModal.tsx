"use client";

import React from "react";
import type { GradedAttemptSummary } from "@/components/ExamResultView";
import { formatDurationCompact } from "@/lib/leaderboard-shared";

interface ExamEndedModalProps {
  open: boolean;
  loading?: boolean;
  result: GradedAttemptSummary | null;
  onViewResults: () => void;
  onBackHome: () => void;
}

export function ExamEndedModal({
  open,
  loading = false,
  result,
  onViewResults,
  onBackHome,
}: ExamEndedModalProps) {
  if (!open) return null;

  const isAutoSubmitted = result?.status === "auto_submitted";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-ended-title"
    >
      <div className="w-full max-w-md rounded-3xl bg-white border border-gray-200/90 shadow-2xl p-6 sm:p-8 text-center space-y-5 animate-fade-up">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#eff6ff] border border-[#bfdbfe] text-[#2563eb] flex items-center justify-center">
          {loading ? (
            <span className="w-6 h-6 rounded-full border-2 border-[#2563eb]/30 border-t-[#2563eb] animate-spin" />
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              className="w-7 h-7"
              aria-hidden="true"
            >
              <path
                d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#eff6ff] text-[#1d4ed8] text-[11px] font-bold">
            {loading
              ? "Submitting Exam..."
              : isAutoSubmitted
                ? "Time Expired · Auto-Submitted"
                : "Exam Submitted"}
          </span>

          <h2
            id="exam-ended-title"
            className="text-xl sm:text-2xl font-extrabold text-gray-900 tracking-tight"
          >
            {isAutoSubmitted
              ? "Your exam has ended"
              : "Your exam has been submitted"}
          </h2>

          <p className="text-xs sm:text-sm text-gray-500 leading-relaxed">
            {loading
              ? "Please hold on while we finish grading your answers."
              : "Your answers have been safely submitted and graded. You can inspect your results now or head back to your dashboard."}
          </p>
        </div>

        {result && !loading && (
          <div className="inline-flex flex-wrap items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200/80 text-xs font-semibold text-gray-600">
            <span>{result.subjects.join(" · ")}</span>
            <span className="text-gray-300">•</span>
            <span>
              Completed in {formatDurationCompact(result.timeTakenSeconds)}
            </span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={onBackHome}
            className="w-full sm:flex-1 px-5 py-2.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-sm font-semibold text-gray-800 transition-colors cursor-pointer"
          >
            Back to Home
          </button>

          <button
            type="button"
            disabled={loading || !result}
            onClick={onViewResults}
            className="w-full sm:flex-1 px-5 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
          >
            {loading ? "Grading..." : "View Results"}
          </button>
        </div>
      </div>
    </div>
  );
}
