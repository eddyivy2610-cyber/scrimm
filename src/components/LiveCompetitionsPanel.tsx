"use client";

import React, { useEffect, useState } from "react";
import type { PreviewQuestion } from "@/components/Phase1Preview";
import { RankedExamRulesModal } from "@/components/RankedExamRulesModal";
import type { SittingType } from "@/models/ExamWindow";
import type { OptionKey } from "@/models/Question";
import type { ExamCategory, RankedExamStatus } from "@/models/RankedExam";

export interface RankedWindowInfo {
  id: string;
  sitting: SittingType;
  opensAt: string;
  latestStartAt: string;
  closesAt: string;
  status: string;
}

export interface RankedExamCardItem {
  id: string;
  title: string;
  description: string;
  category: ExamCategory;
  subject: string | null;
  subjects: string[];
  totalQuestions: number;
  durationMinutes: number;
  totalMarks: number;
  status: RankedExamStatus;
  openAt: string;
  closeAt: string;
  windows: RankedWindowInfo[];
  myAttempt: {
    id: string;
    sitting: SittingType | null;
    status: string;
    score: number;
    maxScore: number;
    percentage: number;
  } | null;
}

export interface StartedRankedAttemptPayload {
  attemptId: string;
  sessionToken: string;
  subjects: string[];
  sitting: SittingType | null;
  startedAt: string;
  deadlineAt: string;
  remainingSeconds: number;
  savedAnswers: Record<string, OptionKey>;
  questions: PreviewQuestion[];
  resumed: boolean;
}

interface LiveCompetitionsPanelProps {
  isAuthenticated: boolean;
  onRequireAuth: (reason: string) => void;
  onStartedAttempt: (payload: StartedRankedAttemptPayload) => void;
  onOpenAttempt: (attemptId: string) => void;
}

function formatLagosShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function LiveCompetitionsPanel({
  isAuthenticated,
  onRequireAuth,
  onStartedAttempt,
  onOpenAttempt,
}: LiveCompetitionsPanelProps) {
  const [exams, setExams] = useState<RankedExamCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pendingStart, setPendingStart] = useState<{
    exam: RankedExamCardItem;
    sitting: SittingType;
  } | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/exams/ranked", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { exams: [] }))
      .then((data: { exams?: RankedExamCardItem[] }) => {
        if (!active) return;
        setExams(data.exams ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });

    const tick = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      active = false;
      window.clearInterval(tick);
    };
  }, []);

  const visibleExams = exams.filter(
    (e) =>
      e.status === "open" ||
      e.status === "scheduled" ||
      Boolean(e.myAttempt)
  );

  const launchSitting = async (
    exam: RankedExamCardItem,
    sitting: SittingType,
    selectedSubjects?: string[]
  ) => {
    setStarting(true);
    setStartError(null);
    try {
      const res = await fetch(`/api/exams/ranked/${exam.id}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sitting,
          selectedSubjects,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as StartedRankedAttemptPayload & {
        error?: string;
      };
      if (!res.ok) {
        setStartError(data.error || "Unable to start this ranked competition.");
        return;
      }
      setPendingStart(null);
      onStartedAttempt(data);
    } catch {
      setStartError("Network error while starting competition. Please try again.");
    } finally {
      setStarting(false);
    }
  };

  if (loading || visibleExams.length === 0) {
    return null;
  }

  return (
    <section className="space-y-3 animate-fade-up">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-gray-900 tracking-tight">
            Live Competitions
          </h2>
          <p className="text-xs text-gray-500">
            Official timed sittings that count toward Scrimm Educational leaderboards.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleExams.map((exam) => {
          const isOpen = exam.status === "open";
          const isScheduled = exam.status === "scheduled";
          const attempt = exam.myAttempt;

          return (
            <div
              key={exam.id}
              className="rounded-2xl bg-white border border-gray-200/80 p-5 shadow-2xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      isOpen
                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                        : isScheduled
                          ? "bg-[#eff6ff] border-[#bfdbfe] text-[#1d4ed8]"
                          : "bg-gray-100 border-gray-200 text-gray-600"
                    }`}
                  >
                    {isOpen && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    )}
                    {isOpen
                      ? "Live Now"
                      : isScheduled
                        ? "Upcoming"
                        : exam.status === "published"
                          ? "Finalized"
                          : "Closed"}
                  </span>

                  <span className="text-[11px] font-semibold text-gray-500">
                    {exam.category === "full_mock"
                      ? exam.subjects.length > 4
                        ? "Full Mock · Pick 4"
                        : "Full Mock"
                      : exam.subject || "Subject"}
                    {" · "}
                    {exam.durationMinutes}m
                  </span>
                </div>

                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-gray-900">
                    {exam.title}
                  </h3>
                  {exam.description && (
                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">
                      {exam.description}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 pt-1">
                  {exam.windows.map((win) => {
                    const opensMs = new Date(win.opensAt).getTime();
                    const latestMs = new Date(win.latestStartAt).getTime();
                    const closesMs = new Date(win.closesAt).getTime();
                    const canEnterNow =
                      isOpen &&
                      win.status === "open" &&
                      nowMs >= opensMs &&
                      nowMs <= latestMs &&
                      nowMs < closesMs;

                    return (
                      <div
                        key={win.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 border border-gray-200/70 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-gray-800 capitalize">
                            {win.sitting} Sitting
                          </span>
                          <span className="text-gray-400 mx-1.5">·</span>
                          <span className="text-gray-500">
                            {formatLagosShort(win.opensAt)} WAT
                          </span>
                        </div>

                        {!attempt && canEnterNow && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!isAuthenticated) {
                                onRequireAuth(
                                  "Sign in to enter a live ranked competition."
                                );
                                return;
                              }
                              setStartError(null);
                              setPendingStart({ exam, sitting: win.sitting });
                            }}
                            className="px-3 py-1 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                          >
                            Enter
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {attempt && (
                <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                  <div className="text-xs">
                    {attempt.status === "in_progress" ? (
                      <span className="font-bold text-emerald-700">
                        Attempt in progress ({attempt.sitting} sitting)
                      </span>
                    ) : (
                      <span className="font-semibold text-gray-700">
                        Submitted:{" "}
                        <strong className="text-[#1d4ed8]">
                          {exam.category === "full_mock"
                            ? `${attempt.score}/${attempt.maxScore}`
                            : `${attempt.percentage}%`}
                        </strong>
                      </span>
                    )}
                  </div>

                  {attempt.status === "in_progress" && attempt.sitting ? (
                    <button
                      type="button"
                      disabled={starting}
                      onClick={() => void launchSitting(exam, attempt.sitting!)}
                      className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                      {starting ? "Resuming..." : "Resume"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenAttempt(attempt.id)}
                      className="px-3.5 py-1.5 rounded-full bg-[#eff6ff] hover:bg-[#dbeafe] text-[#1d4ed8] text-xs font-bold cursor-pointer transition-colors"
                    >
                      View Result
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {pendingStart && (
        <RankedExamRulesModal
          open={Boolean(pendingStart)}
          title={pendingStart.exam.title}
          sitting={pendingStart.sitting}
          durationMinutes={pendingStart.exam.durationMinutes}
          availableSubjects={pendingStart.exam.subjects}
          loading={starting}
          error={startError}
          onClose={() => {
            if (!starting) {
              setPendingStart(null);
              setStartError(null);
            }
          }}
          onConfirmStart={(selectedSubjects) =>
            void launchSitting(
              pendingStart.exam,
              pendingStart.sitting,
              selectedSubjects
            )
          }
        />
      )}
    </section>
  );
}
