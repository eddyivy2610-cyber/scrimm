"use client";

import React, { useState } from "react";
import { MathText } from "@/components/MathText";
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

export interface WeakTopicSummary {
  key: string;
  subject: string;
  topic: string;
  correct: number;
  total: number;
  missed: number;
  firstMissedIndex: number;
}

interface LessonState {
  text: string;
  streaming: boolean;
  error: string | null;
  model: string | null;
}

interface ExamResultViewProps {
  result: GradedAttemptSummary;
  weakTopics?: WeakTopicSummary[];
  onReviewAnswers: () => void;
  onReviewTopic?: (subject: string, questionIndex: number) => void;
  onBackHome: () => void;
}

export function ExamResultView({
  result,
  weakTopics = [],
  onReviewAnswers,
  onReviewTopic,
  onBackHome,
}: ExamResultViewProps) {
  const isFullMock = result.category === "full_mock";
  const [openTopicKey, setOpenTopicKey] = useState<string | null>(null);
  const [lessonsByKey, setLessonsByKey] = useState<Record<string, LessonState>>(
    {}
  );

  const handleToggleLesson = async (item: WeakTopicSummary) => {
    if (openTopicKey === item.key) {
      setOpenTopicKey(null);
      return;
    }
    setOpenTopicKey(item.key);

    const existing = lessonsByKey[item.key];
    if (existing?.text || existing?.streaming) return;

    setLessonsByKey((prev) => ({
      ...prev,
      [item.key]: { text: "", streaming: true, error: null, model: null },
    }));

    try {
      const res = await fetch("/api/ai/lesson", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attemptId: result.id,
          subject: item.subject,
          topic: item.topic,
        }),
      });

      if (!res.ok) {
        let message = "Unable to generate mini-lesson right now.";
        try {
          const json = (await res.json()) as { error?: string };
          if (json.error) message = json.error;
        } catch {
          // ignore non-JSON body
        }
        setLessonsByKey((prev) => ({
          ...prev,
          [item.key]: { text: "", streaming: false, error: message, model: null },
        }));
        return;
      }

      const model = res.headers.get("X-AI-Model");
      if (!res.body) {
        const full = await res.text();
        setLessonsByKey((prev) => ({
          ...prev,
          [item.key]: { text: full, streaming: false, error: null, model },
        }));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });
        setLessonsByKey((prev) => ({
          ...prev,
          [item.key]: {
            text: accumulated,
            streaming: true,
            error: null,
            model,
          },
        }));
      }

      setLessonsByKey((prev) => ({
        ...prev,
        [item.key]: {
          text: accumulated,
          streaming: false,
          error: null,
          model,
        },
      }));
    } catch {
      setLessonsByKey((prev) => ({
        ...prev,
        [item.key]: {
          text: "",
          streaming: false,
          error: "Network error while loading mini-lesson. Please try again.",
          model: null,
        },
      }));
    }
  };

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

          {/* Weak Topics & Personalized Mini-Lessons */}
          {result.reviewAllowed && weakTopics.length > 0 && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-gray-900">
                    Topics to Revise
                  </h2>
                  <p className="text-xs text-gray-500">
                    Focused mini-lessons based on the questions you missed.
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                  {weakTopics.length}{" "}
                  {weakTopics.length === 1 ? "topic" : "topics"} to strengthen
                </span>
              </div>

              <div className="space-y-2.5">
                {weakTopics.slice(0, 6).map((item) => {
                  const isOpen = openTopicKey === item.key;
                  const lesson = lessonsByKey[item.key];
                  return (
                    <div
                      key={item.key}
                      className="rounded-xl border border-gray-200 bg-white overflow-hidden"
                    >
                      <div className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs sm:text-sm font-bold text-gray-900">
                              {item.topic}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-semibold">
                              {item.subject}
                            </span>
                          </div>
                          <div className="text-xs text-gray-500 mt-0.5">
                            {item.correct} of {item.total} correct ·{" "}
                            <span className="text-red-600 font-semibold">
                              {item.missed} missed
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {onReviewTopic && (
                            <button
                              type="button"
                              onClick={() =>
                                onReviewTopic(
                                  item.subject,
                                  item.firstMissedIndex
                                )
                              }
                              className="px-3 py-1.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 cursor-pointer"
                            >
                              Review Missed
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleToggleLesson(item)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#eff6ff] hover:bg-[#dbeafe] border border-[#bfdbfe] text-[#1d4ed8] text-xs font-bold cursor-pointer transition-colors"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill="#2563eb"
                              className="w-3.5 h-3.5 shrink-0"
                              aria-hidden="true"
                            >
                              <path d="M10 2.5 11.7 7.3 16.5 9l-4.8 1.7L10 15.5l-1.7-4.8L3.5 9l4.8-1.7L10 2.5Zm8.5 10.5.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6Z" />
                            </svg>
                            <span>{isOpen ? "Hide Lesson" : "Mini-Lesson"}</span>
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="px-4 py-3.5 border-t border-gray-100 bg-[#f8fbff] text-xs sm:text-sm text-gray-700 leading-relaxed space-y-2">
                          {lesson?.error ? (
                            <p className="text-red-600 font-medium">
                              {lesson.error}
                            </p>
                          ) : lesson?.text ? (
                            <div className="whitespace-pre-line">
                              <MathText text={lesson.text} />
                              {lesson.streaming && (
                                <span className="inline-block w-1.5 h-3.5 ml-1 bg-[#2563eb] animate-pulse align-middle" />
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 text-xs text-gray-500">
                              <span className="w-3.5 h-3.5 rounded-full border-2 border-[#2563eb]/30 border-t-[#2563eb] animate-spin" />
                              <span>
                                Preparing your tailored {item.topic} mini-lesson...
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!result.reviewAllowed && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
              Answer review, topic mini-lessons, and AI explanations will unlock
              once this ranked examination closes.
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
