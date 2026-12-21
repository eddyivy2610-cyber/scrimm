"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AiExplanationDrop } from "@/components/AiExplanationDrop";
import { CalculatorModal } from "@/components/CalculatorModal";
import { MathText } from "@/components/MathText";
import { QuestionImageCanvas } from "@/components/QuestionImageCanvas";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";
import type { OptionKey } from "@/models/Question";

const EXAM_DURATION_SECONDS = 2 * 60 * 60; // 2-hour UTME timer
export const LOW_TIME_THRESHOLD_SECONDS = 5 * 60; // Turns red in final 5 minutes

export function isLowTimeRemaining(secondsLeft: number): boolean {
  return secondsLeft <= LOW_TIME_THRESHOLD_SECONDS;
}

function formatTimeRemaining(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

export interface PreviewQuestion {
  sourceHash: string;
  sourceId?: string;
  subject: string;
  year: number;
  topic: string;
  questionType: "objective" | "comprehension" | "cloze";
  passageTitle?: string;
  passageBody?: string;
  instruction: string;
  prompt: string;
  imageUrl: string | null;
  options: Record<OptionKey, string>;
}

export interface PreviewInspectionSummary {
  totalFiles: number;
  totalScanned: number;
  validCount: number;
  errorCount: number;
  warningCount: number;
  passageCount: number;
  dbConfigured: boolean;
  dbQuestionCount: number | null;
  bySubject: Record<string, { total: number; years: Record<number, number> }>;
  issues: Array<{
    file: string;
    index: number;
    code: string;
    message: string;
    severity: "error" | "warning";
  }>;
}

interface Phase1PreviewProps {
  summary?: PreviewInspectionSummary;
  questionsBySubject: Record<string, PreviewQuestion[]>;
  subjects: string[];
  initialSubject?: string;
  initialQuestionIndex?: number;
  initialMode?: "test" | "practice" | "review";
  isRankedExam?: boolean;
  candidateLabel?: string;
  fieldLabel?: string;
  isAuthenticated?: boolean;
  initialBookmarkedKeys?: string[];
  attemptId?: string;
  sessionToken?: string;
  deadlineAt?: string;
  initialAnswers?: Record<string, OptionKey>;
  reviewAnswersMap?: Record<
    string,
    { correctOption: OptionKey; explanation: string }
  >;
  onExamSubmitted?: (attemptId: string) => void;
  onToggleBookmark?: (sourceHash: string) => void;
  onRequireAuth?: (reason: string) => void;
  onBackHome?: () => void;
}

interface PracticeFeedback {
  isCorrect: boolean;
  correctOption: OptionKey;
  explanation: string;
}

const OPTION_LIST: OptionKey[] = ["A", "B", "C", "D"];

export function Phase1Preview({
  questionsBySubject,
  subjects,
  initialSubject,
  initialQuestionIndex = 0,
  initialMode = "test",
  isRankedExam = false,
  candidateLabel,
  fieldLabel,
  isAuthenticated = false,
  initialBookmarkedKeys,
  attemptId,
  sessionToken,
  deadlineAt,
  initialAnswers,
  reviewAnswersMap,
  onExamSubmitted,
  onToggleBookmark,
  onRequireAuth,
  onBackHome,
}: Phase1PreviewProps) {
  const [sessionMode, setSessionMode] = useState<"test" | "practice" | "review">(
    initialMode
  );
  const initialResolvedSubject =
    initialSubject && subjects.includes(initialSubject)
      ? initialSubject
      : (subjects[0] ?? "English");
  const [activeSubject, setActiveSubject] = useState<string>(
    initialResolvedSubject
  );
  const [yearFilter, setYearFilter] = useState<number | "all">("all");
  const [indexBySubject, setIndexBySubject] = useState<Record<string, number>>(
    () =>
      initialQuestionIndex > 0
        ? { [initialResolvedSubject]: initialQuestionIndex }
        : {}
  );
  const [selectedByHash, setSelectedByHash] = useState<
    Record<string, OptionKey>
  >(() => {
    const merged: Record<string, OptionKey> = { ...(initialAnswers ?? {}) };
    if (typeof window !== "undefined" && attemptId) {
      try {
        const cached = window.localStorage.getItem(`scrimm_attempt_${attemptId}`);
        if (cached) {
          const parsed = JSON.parse(cached) as Record<string, OptionKey>;
          Object.assign(merged, parsed);
        }
      } catch {
        // Ignore storage read errors
      }
    }
    return merged;
  });
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "offline"
  >("idle");
  const [submitting, setSubmitting] = useState(false);
  const [endConfirmOpen, setEndConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [sessionConflict, setSessionConflict] = useState<string | null>(null);
  const [proctorBlur, setProctorBlur] = useState(false);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [proctorNotice, setProctorNotice] = useState<string | null>(null);
  const isRankedLive = sessionMode === "test" && isRankedExam;
  const watermarkText = useMemo(() => {
    const label = candidateLabel?.trim() || "Scrimm Candidate";
    const shortId = attemptId ? attemptId.slice(-6).toUpperCase() : "RANKED";
    return `${label} · #${shortId}`;
  }, [candidateLabel, attemptId]);
  const [feedbackByHash, setFeedbackByHash] = useState<
    Record<string, PracticeFeedback>
  >({});
  const [checkingHash, setCheckingHash] = useState<string | null>(null);
  const [flaggedByHash, setFlaggedByHash] = useState<Record<string, boolean>>(
    () => {
      const initial: Record<string, boolean> = {};
      for (const key of initialBookmarkedKeys ?? []) {
        initial[key] = true;
      }
      return initial;
    }
  );
  const [visitedByHash, setVisitedByHash] = useState<Record<string, boolean>>(
    {}
  );
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() => {
    if (deadlineAt) {
      return Math.max(
        0,
        Math.ceil((new Date(deadlineAt).getTime() - Date.now()) / 1000)
      );
    }
    return EXAM_DURATION_SECONDS;
  });
  const deadlineRef = useRef<number | null>(
    deadlineAt ? new Date(deadlineAt).getTime() : null
  );
  const submittedRef = useRef(false);
  const answersRef = useRef<Record<string, OptionKey>>(selectedByHash);
  const tabSwitchCountRef = useRef(0);

  useEffect(() => {
    answersRef.current = selectedByHash;
  }, [selectedByHash]);

  useEffect(() => {
    tabSwitchCountRef.current = tabSwitchCount;
  }, [tabSwitchCount]);

  const submitServerAttempt = async () => {
    if (!attemptId || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/exams/attempts/${attemptId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionToken,
          answers: answersRef.current,
          tabSwitchCount: tabSwitchCountRef.current,
        }),
      });
      if (res.ok) {
        const submitJson = (await res.json().catch(() => ({}))) as {
          queued?: boolean;
        };

        if (submitJson.queued) {
          // Wait briefly while the bounded-concurrency submission queue grades this ranked attempt
          for (let i = 0; i < 15; i++) {
            await new Promise((r) => window.setTimeout(r, 800));
            const pollRes = await fetch(`/api/exams/attempts/${attemptId}`, {
              cache: "no-store",
            });
            if (pollRes.ok) {
              const pollJson = (await pollRes.json()) as {
                attempt?: { status?: string };
              };
              if (
                pollJson.attempt?.status &&
                pollJson.attempt.status !== "in_progress"
              ) {
                break;
              }
            }
          }
        }

        try {
          window.localStorage.removeItem(`scrimm_attempt_${attemptId}`);
        } catch {
          // Ignore storage cleanup errors
        }
        onExamSubmitted?.(attemptId);
      } else {
        submittedRef.current = false;
      }
    } catch {
      submittedRef.current = false;
    } finally {
      setSubmitting(false);
    }
  };

  const cancelServerAttempt = async () => {
    if (cancelling || submitting) return;
    if (!attemptId) {
      setEndConfirmOpen(false);
      onBackHome?.();
      return;
    }

    submittedRef.current = true;
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await fetch(`/api/exams/attempts/${attemptId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionToken }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        submittedRef.current = false;
        setCancelError(
          errData.error || "Could not cancel the exam. Please try again."
        );
        return;
      }

      try {
        window.localStorage.removeItem(`scrimm_attempt_${attemptId}`);
      } catch {
        // Ignore storage cleanup errors
      }
      setEndConfirmOpen(false);
      onBackHome?.();
    } catch {
      submittedRef.current = false;
      setCancelError("Network error while cancelling exam. Please try again.");
    } finally {
      setCancelling(false);
    }
  };

  const totalQuestionCount = useMemo(
    () =>
      subjects.reduce(
        (sum, subj) => sum + (questionsBySubject[subj]?.length ?? 0),
        0
      ),
    [subjects, questionsBySubject]
  );

  const totalAnsweredCount = useMemo(
    () => Object.keys(selectedByHash).length,
    [selectedByHash]
  );

  useEffect(() => {
    if (sessionMode !== "test") return;
    if (!deadlineRef.current) {
      deadlineRef.current = deadlineAt
        ? new Date(deadlineAt).getTime()
        : Date.now() + EXAM_DURATION_SECONDS * 1000;
    }
    const tick = () => {
      if (!deadlineRef.current || submittedRef.current) return;
      const remaining = Math.max(
        0,
        Math.ceil((deadlineRef.current - Date.now()) / 1000)
      );
      setSecondsLeft(remaining);
      if (remaining === 0 && attemptId && !submittedRef.current) {
        void submitServerAttempt();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  });

  // Sync autosave when browser reconnects after offline period
  useEffect(() => {
    if (!attemptId || !sessionToken || sessionMode !== "test") return;
    const onOnline = async () => {
      setSaveState("saving");
      try {
        const res = await fetch(`/api/exams/attempts/${attemptId}/autosave`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionToken,
            answers: answersRef.current,
            tabSwitchCount: tabSwitchCountRef.current,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { autoSubmitted?: boolean };
          setSaveState("saved");
          if (data.autoSubmitted) {
            onExamSubmitted?.(attemptId);
          }
        }
      } catch {
        setSaveState("offline");
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [attemptId, sessionToken, sessionMode, onExamSubmitted]);

  // Anti-cheat deterrents strictly for live Ranked / Leaderboard exams (never for regular mocks or review)
  useEffect(() => {
    if (!isRankedLive) return;

    const triggerNotice = (msg: string) => {
      setProctorNotice(msg);
      window.setTimeout(() => {
        setProctorNotice((curr) => (curr === msg ? null : curr));
      }, 4500);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setProctorBlur(true);
        setTabSwitchCount((c) => {
          const next = c + 1;
          triggerNotice(
            `Tab switch detected (${next}). Leaving the exam screen during a ranked exam is logged.`
          );
          return next;
        });
      } else {
        setProctorBlur(false);
      }
    };

    const handleWindowBlur = () => {
      setProctorBlur(true);
    };

    const handleWindowFocus = () => {
      setProctorBlur(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const isBlockedShortcut =
        e.key === "PrintScreen" ||
        e.key === "F12" ||
        (mod && (key === "c" || key === "p" || key === "s" || key === "u")) ||
        (mod && e.shiftKey && (key === "i" || key === "j" || key === "s"));

      if (isBlockedShortcut) {
        e.preventDefault();
        triggerNotice(
          "Copying, printing, and screen-capture shortcuts are disabled during live ranked exams."
        );
      }
    };

    const blockEvent = (e: Event) => {
      e.preventDefault();
      triggerNotice("Copying is disabled during live ranked exams.");
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    window.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("copy", blockEvent);
    document.addEventListener("cut", blockEvent);
    document.addEventListener("contextmenu", blockEvent);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      window.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("copy", blockEvent);
      document.removeEventListener("cut", blockEvent);
      document.removeEventListener("contextmenu", blockEvent);
    };
  }, [isRankedLive]);

  const isLowTime = isLowTimeRemaining(secondsLeft);
  const formattedTime = formatTimeRemaining(secondsLeft);

  const subjectQuestions = useMemo(
    () => questionsBySubject[activeSubject] ?? [],
    [questionsBySubject, activeSubject]
  );

  const availableYears = useMemo(
    () =>
      [...new Set(subjectQuestions.map((q) => q.year))].sort((a, b) => b - a),
    [subjectQuestions]
  );

  const questions = useMemo(() => {
    if (sessionMode !== "practice" || yearFilter === "all") {
      return subjectQuestions;
    }
    return subjectQuestions.filter((q) => q.year === yearFilter);
  }, [subjectQuestions, sessionMode, yearFilter]);

  const currentIndex = Math.min(
    indexBySubject[activeSubject] ?? 0,
    Math.max(0, questions.length - 1)
  );
  const currentQuestion = questions[currentIndex];

  const markVisited = (idx: number) => {
    const q = questions[idx];
    if (q) {
      setVisitedByHash((prev) =>
        prev[q.sourceHash] ? prev : { ...prev, [q.sourceHash]: true }
      );
    }
  };

  const setCurrentIndex = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= questions.length) return;
    markVisited(currentIndex);
    setIndexBySubject((prev) => ({ ...prev, [activeSubject]: nextIdx }));
  };

  const toggleFlag = (sourceHash: string) => {
    if (!isAuthenticated) {
      onRequireAuth?.("Sign in to save bookmarks to your account.");
      return;
    }
    setFlaggedByHash((prev) => ({
      ...prev,
      [sourceHash]: !prev[sourceHash],
    }));
    onToggleBookmark?.(sourceHash);
  };

  const handleSelectOption = async (question: PreviewQuestion, optKey: OptionKey) => {
    if (sessionMode === "review") return;
    if (sessionMode === "practice" && feedbackByHash[question.sourceHash]) {
      return;
    }

    const nextAnswers: Record<string, OptionKey> = {
      ...selectedByHash,
      [question.sourceHash]: optKey,
    };
    setSelectedByHash(nextAnswers);

    if (sessionMode === "test" && attemptId && sessionToken) {
      try {
        window.localStorage.setItem(
          `scrimm_attempt_${attemptId}`,
          JSON.stringify(nextAnswers)
        );
      } catch {
        // Ignore storage quota errors
      }
      setSaveState("saving");
      try {
        const res = await fetch(`/api/exams/attempts/${attemptId}/autosave`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionToken,
            answers: { [question.sourceHash]: optKey },
            tabSwitchCount: tabSwitchCountRef.current,
          }),
        });
        if (res.status === 409) {
          const err = (await res.json()) as { error?: string };
          setSessionConflict(
            err.error ?? "This exam is active in another session."
          );
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { autoSubmitted?: boolean };
          setSaveState("saved");
          if (data.autoSubmitted) {
            onExamSubmitted?.(attemptId);
          }
        } else {
          setSaveState("offline");
        }
      } catch {
        setSaveState("offline");
      }
      return;
    }

    if (sessionMode === "practice") {
      setCheckingHash(question.sourceHash);
      try {
        const res = await fetch("/api/practice/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questionKey: question.sourceHash,
            selectedOption: optKey,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as PracticeFeedback;
          setFeedbackByHash((prev) => ({
            ...prev,
            [question.sourceHash]: data,
          }));
        }
      } finally {
        setCheckingHash((prev) => (prev === question.sourceHash ? null : prev));
      }
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        calculatorOpen ||
        endConfirmOpen ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const key = e.key.toUpperCase();
      if (key === "N") {
        setCurrentIndex(currentIndex + 1);
      } else if (key === "P") {
        setCurrentIndex(currentIndex - 1);
      } else if (
        (sessionMode === "test" || sessionMode === "practice") &&
        (key === "A" || key === "B" || key === "C" || key === "D") &&
        currentQuestion
      ) {
        void handleSelectOption(currentQuestion, key as OptionKey);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const renderNavigatorSidebar = () => (
    <div className="flex flex-col h-full bg-white">
      {/* Brand Header matching top bar height */}
      <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2.5 shrink-0">
        <ScrimmLogoMark size="sm" />
        <span className="text-lg font-extrabold tracking-tight text-gray-900 leading-none">
          scrimm
          <sub className="text-[#2563eb] text-[11px] font-extrabold ml-0.5">
            edu
          </sub>
        </span>
      </div>

      {/* Single-Viewport Navigator Body + Bottom Timer */}
      <div className="flex-1 min-h-0 flex flex-col justify-between p-4">
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Question Navigator Heading */}
          <div className="shrink-0">
            <h2 className="text-sm font-bold text-gray-900">
              Question Navigator
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Question {questions.length ? currentIndex + 1 : 0} of{" "}
              {questions.length}
            </p>
          </div>

          {/* 5-Column Rounded Tile Grid */}
          <div className="mt-2.5 flex-1 min-h-0 overflow-y-auto pr-0.5">
            <div className="grid grid-cols-5 gap-1.5 py-0.5">
              {questions.map((q, idx) => {
                const isCurrent = idx === currentIndex;
                const isAnswered = Boolean(selectedByHash[q.sourceHash]);
                const isVisited = Boolean(visitedByHash[q.sourceHash]);
                return (
                  <button
                    key={q.sourceHash}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setMobileNavOpen(false);
                    }}
                    className={`relative h-8 w-full rounded-lg text-xs transition-all cursor-pointer flex items-center justify-center ${
                      isCurrent
                        ? "bg-[#2563eb] text-white font-bold shadow-xs"
                        : isAnswered
                          ? "bg-white border border-gray-200/80 text-gray-800 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] hover:border-[#93c5fd]"
                          : isVisited
                            ? "bg-[#f1f5f9] text-gray-700 font-medium hover:bg-[#e2e8f0]"
                            : "bg-white border border-gray-100 text-gray-800 font-medium shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#93c5fd]"
                    }`}
                  >
                    {idx + 1}
                    {isAnswered && !isCurrent && (
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#22c55e] text-white flex items-center justify-center ring-2 ring-white"
                        aria-label="Answered"
                      >
                        <svg
                          viewBox="0 0 12 12"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          className="w-2 h-2"
                        >
                          <path
                            d="m2.5 6.2 2.2 2.2 4.8-4.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Exact 3-Item Legend */}
          <div className="space-y-1.5 pt-2.5 shrink-0 text-[11px] text-gray-500">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb] shrink-0" />
              <span>Current</span>
            </div>
            <div className="flex items-center gap-2">
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="#22c55e"
                strokeWidth="2.4"
                className="w-3 h-3 shrink-0"
                aria-hidden="true"
              >
                <path
                  d="m3 8.5 3.2 3.2L13 4.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Answered</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#dde3ec] shrink-0" />
              <span>Not Answered</span>
            </div>
          </div>
        </div>

        {/* Bottom Time Remaining Card */}
        <div className="pt-3 shrink-0">
          <div
            className={`rounded-2xl px-3.5 py-2.5 flex items-center gap-3 transition-colors ${
              isLowTime
                ? "bg-red-50 border border-red-300 shadow-2xs"
                : "bg-[#eff6ff]"
            }`}
          >
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                isLowTime
                  ? "bg-red-600 text-white animate-pulse"
                  : "bg-[#dbeafe] text-[#2563eb]"
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                  isLowTime ? "border-white" : "border-[#2563eb]"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  className="w-3 h-3"
                >
                  <path d="M12 7v5l3 2" strokeLinecap="round" />
                </svg>
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`text-[10px] font-semibold ${
                    isLowTime ? "text-red-700" : "text-gray-700"
                  }`}
                >
                  Time Remaining
                </span>
                {isLowTime && (
                  <span className="text-[9px] font-bold uppercase tracking-wide text-red-600">
                    Low
                  </span>
                )}
              </div>
              <div
                className={`text-lg font-extrabold tracking-tight tabular-nums leading-tight ${
                  isLowTime ? "text-red-600" : "text-gray-900"
                }`}
              >
                {formattedTime}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const isFlaggedCurrent = currentQuestion
    ? Boolean(flaggedByHash[currentQuestion.sourceHash])
    : false;

  return (
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden bg-[#f5f6f8] text-gray-900 flex flex-col lg:flex-row">
      {/* Desktop Left Question Navigator Sidebar */}
      <aside className="hidden lg:block w-60 xl:w-64 h-full border-r border-gray-200/80 bg-white shrink-0">
        {renderNavigatorSidebar()}
      </aside>

      {/* Mobile Navigator Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/30"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full shadow-xl">
            {renderNavigatorSidebar()}
          </aside>
        </div>
      )}

      {/* Main Test Column */}
      <div className="flex-1 lg:min-h-0 flex flex-col min-w-0 lg:overflow-hidden">
        {/* Top Header with subtle blue curved accent */}
        <header className="sticky top-0 z-20 lg:static relative overflow-hidden bg-white border-b border-gray-200/80 px-4 sm:px-6 py-2.5 shrink-0">
          {/* Decorative top-right blue wave matching reference */}
          <svg
            viewBox="0 0 360 90"
            className="hidden sm:block absolute top-0 right-0 h-full w-72 pointer-events-none"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M20,0 C110,15 160,65 360,90 L360,0 Z"
              fill="#eff6ff"
            />
            <path
              d="M120,0 C190,22 250,56 360,72 L360,0 Z"
              fill="#bfdbfe"
              opacity="0.7"
            />
          </svg>

          <div className="relative z-10 max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open question navigator"
                className="lg:hidden p-2 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="w-5 h-5"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
                </svg>
              </button>

              <div className="w-9 h-9 rounded-lg bg-[#eff6ff] text-[#2563eb] flex items-center justify-center shrink-0">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="w-5 h-5"
                >
                  <path d="M2 6.5A2.5 2.5 0 0 1 4.5 4H12v16H4.5A2.5 2.5 0 0 1 2 17.5v-11ZM22 6.5A2.5 2.5 0 0 0 19.5 4H12v16h7.5a2.5 2.5 0 0 0 2.5-2.5v-11Z" />
                </svg>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-extrabold text-gray-900 truncate">
                    {activeSubject}{" "}
                    {sessionMode === "review"
                      ? "Review Mode"
                      : sessionMode === "practice"
                        ? "Practice Mode"
                        : "Mock Exam"}
                  </h1>
                  {sessionMode === "review" && (
                    <span className="px-2 py-0.5 rounded-full bg-[#eff6ff] border border-[#bfdbfe] text-[#1d4ed8] text-[10px] font-bold shrink-0">
                      Review
                    </span>
                  )}
                  {sessionMode === "practice" && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold shrink-0">
                      Instant Feedback
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500">
                  {fieldLabel ? `${fieldLabel} · ` : ""}
                  {questions.length} Questions ·{" "}
                  {sessionMode === "practice" ? "Self-Paced" : "2 Hours"} · Keys
                  A–D, N, P
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div
                className={`lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold tabular-nums ${
                  isLowTime
                    ? "bg-red-50 text-red-600 border border-red-300"
                    : "bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]"
                }`}
                aria-label="Time Remaining"
              >
                {isLowTime && (
                  <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                )}
                <span>{formattedTime}</span>
              </div>

              <button
                type="button"
                onClick={() => setCalculatorOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-[#eff6ff] hover:border-[#93c5fd] text-xs font-semibold text-gray-700 hover:text-[#1d4ed8] shadow-2xs cursor-pointer transition-colors"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  className="w-4 h-4"
                >
                  <rect x="5" y="3" width="14" height="18" rx="2" />
                  <path
                    d="M8 7h8M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h.01"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="hidden sm:inline">Calculator</span>
                <span className="sm:hidden">Calc</span>
              </button>

              {sessionMode === "test" && attemptId && (
                <span className="hidden md:inline-flex items-center px-2.5 py-1 rounded-full bg-gray-100 text-[11px] font-semibold text-gray-600">
                  {saveState === "saving"
                    ? "Saving..."
                    : saveState === "saved"
                      ? "Saved"
                      : saveState === "offline"
                        ? "Offline · Saved locally"
                        : "Autosave on"}
                </span>
              )}

              {sessionMode === "test" && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    if (attemptId) {
                      void submitServerAttempt();
                    } else {
                      setSessionMode("review");
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-2xs cursor-pointer transition-colors bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white"
                >
                  <span>{submitting ? "Submitting..." : "Submit Exam"}</span>
                </button>
              )}

              {onBackHome && (
                <button
                  type="button"
                  disabled={submitting || cancelling}
                  onClick={() => {
                    if (sessionMode === "test") {
                      setCancelError(null);
                      setEndConfirmOpen(true);
                    } else {
                      onBackHome();
                    }
                  }}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold shadow-2xs cursor-pointer transition-colors disabled:opacity-50 ${
                    sessionMode === "test"
                      ? "border-red-200 bg-white hover:bg-red-50 text-red-700"
                      : "border-gray-200 bg-white hover:bg-gray-50 text-gray-800"
                  }`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className={`w-4 h-4 ${
                      sessionMode === "test" ? "text-red-600" : "text-gray-600"
                    }`}
                  >
                    <path
                      d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span>
                    {sessionMode === "review"
                      ? "Exit Review"
                      : sessionMode === "practice"
                        ? "Exit Practice"
                        : "End Exam"}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Subject Switcher Pills + Practice Year Filter */}
          <div className="relative z-10 max-w-5xl mx-auto mt-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {subjects.map((subject) => {
                const isActive = subject === activeSubject;
                return (
                  <button
                    key={subject}
                    type="button"
                    onClick={() => {
                      setActiveSubject(subject);
                      setYearFilter("all");
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[#2563eb] text-white shadow-2xs"
                        : "bg-gray-100 text-gray-600 hover:bg-[#eff6ff] hover:text-[#1d4ed8]"
                    }`}
                  >
                    {subject} ({questionsBySubject[subject]?.length ?? 0})
                  </button>
                );
              })}
            </div>

            {sessionMode === "practice" && (
              <select
                aria-label="Filter by exam year"
                value={yearFilter === "all" ? "all" : String(yearFilter)}
                onChange={(e) => {
                  const val = e.target.value;
                  setYearFilter(val === "all" ? "all" : Number(val));
                  setIndexBySubject((prev) => ({
                    ...prev,
                    [activeSubject]: 0,
                  }));
                }}
                className="shrink-0 bg-white border border-gray-200 rounded-full px-3 py-1 text-xs font-semibold text-gray-700 outline-none focus:border-[#2563eb] cursor-pointer"
              >
                <option value="all">All Years</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            )}
          </div>
        </header>

        {/* Main Question Body */}
        <main className="flex-1 lg:min-h-0 px-4 sm:px-6 pt-3 pb-2 sm:py-4 lg:overflow-hidden flex flex-col">
          <div className="max-w-5xl w-full mx-auto flex-1 lg:min-h-0 flex flex-col gap-3">
            {currentQuestion ? (
              <>
                {isRankedLive && (proctorNotice || tabSwitchCount > 0) && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 flex items-center justify-between gap-2 shrink-0">
                    <span>
                      {proctorNotice ??
                        `Ranked Exam Protection Active · Tab switches recorded: ${tabSwitchCount}`}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0">
                      Protected
                    </span>
                  </div>
                )}

                <section
                  className={`relative flex-1 lg:min-h-0 bg-white border border-gray-200/80 rounded-2xl p-4 sm:p-6 shadow-2xs flex flex-col gap-4 lg:overflow-y-auto overscroll-contain transition-[filter] duration-150 ${
                    isRankedLive ? "select-none" : ""
                  } ${isRankedLive && proctorBlur ? "blur-md" : ""}`}
                >
                  {isRankedLive && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl z-0 flex flex-wrap items-center justify-around gap-10 opacity-[0.045] -rotate-12"
                    >
                      {Array.from({ length: 6 }).map((_, idx) => (
                        <span
                          key={idx}
                          className="text-sm sm:text-base font-extrabold tracking-wider text-gray-900 whitespace-nowrap"
                        >
                          {watermarkText}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="space-y-3">
                    {/* Card Top Row: Question X of Y badge + Bookmark */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center px-3 py-1 rounded-full bg-gray-100 text-xs font-semibold text-gray-700">
                          Question {currentIndex + 1} of {questions.length}
                        </span>
                        <span className="text-xs text-gray-500">
                          {currentQuestion.year} ·{" "}
                          {currentQuestion.topic || "General"}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleFlag(currentQuestion.sourceHash)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          isFlaggedCurrent
                            ? "bg-[#eff6ff] text-[#2563eb]"
                            : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                        }`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill={isFlaggedCurrent ? "currentColor" : "none"}
                          stroke="currentColor"
                          strokeWidth="1.9"
                          className="w-4 h-4"
                        >
                          <path
                            d="M6.5 4.5h11a1 1 0 0 1 1 1v15l-6.5-4-6.5 4v-15a1 1 0 0 1 1-1Z"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>{isFlaggedCurrent ? "Bookmarked" : "Bookmark"}</span>
                      </button>
                    </div>

                    {/* Comprehension Passage (if present) */}
                    {currentQuestion.passageBody && (
                      <aside className="font-reading rounded-xl border border-[#bfdbfe] bg-[#f8fbff] px-4 py-3.5 text-[13.5px] sm:text-[14.5px] leading-[1.7] text-gray-800 max-h-[44vh] sm:max-h-[360px] overflow-y-auto">
                        {currentQuestion.passageTitle && (
                          <h2 className="font-semibold text-[#1d4ed8] text-xs sm:text-sm tracking-wide uppercase mb-1.5">
                            {currentQuestion.passageTitle}
                          </h2>
                        )}
                        <p className="whitespace-pre-line font-normal">
                          {currentQuestion.passageBody}
                        </p>
                      </aside>
                    )}

                    {/* Instruction & Question Prompt */}
                    <div className="space-y-1">
                      {currentQuestion.instruction && (
                        <p className="text-xs italic text-gray-500">
                          {currentQuestion.instruction}
                        </p>
                      )}

                      <div className="text-sm sm:text-base font-bold text-gray-900 leading-snug">
                        <MathText text={currentQuestion.prompt} />
                      </div>
                    </div>

                    {/* Diagram / Image Canvas */}
                    {currentQuestion.imageUrl && (
                      <QuestionImageCanvas
                        src={currentQuestion.imageUrl}
                        alt={`Diagram for ${currentQuestion.subject} question ${currentIndex + 1}`}
                      />
                    )}
                  </div>

                  {/* Option Cards matching reference */}
                  {sessionConflict && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700">
                      {sessionConflict}
                    </div>
                  )}
                  <div className="space-y-2">
                    {OPTION_LIST.map((optKey) => {
                      const isSelected =
                        selectedByHash[currentQuestion.sourceHash] === optKey;
                      const isReview = sessionMode === "review";
                      const practiceFeedback =
                        sessionMode === "practice"
                          ? feedbackByHash[currentQuestion.sourceHash]
                          : undefined;
                      const reviewKey = isReview
                        ? reviewAnswersMap?.[currentQuestion.sourceHash]
                        : undefined;
                      const resolvedCorrectOption =
                        practiceFeedback?.correctOption ??
                        reviewKey?.correctOption;
                      const isLocked =
                        isReview || Boolean(practiceFeedback);
                      const isCorrectChoice = resolvedCorrectOption === optKey;
                      const isWrongSelected =
                        Boolean(resolvedCorrectOption) &&
                        isSelected &&
                        resolvedCorrectOption !== optKey;

                      return (
                        <button
                          key={optKey}
                          type="button"
                          disabled={isLocked}
                          onClick={() =>
                            void handleSelectOption(currentQuestion, optKey)
                          }
                          className={`w-full text-left flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border transition-all ${
                            isLocked ? "cursor-default" : "cursor-pointer"
                          } ${
                            isCorrectChoice
                              ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500/20"
                              : isWrongSelected
                                ? "border-red-400 bg-red-50 ring-1 ring-red-400/20"
                                : isSelected
                                  ? "border-[#2563eb] bg-[#eff6ff] ring-1 ring-[#2563eb]/20"
                                  : isLocked
                                    ? "border-gray-200 bg-white"
                                    : "border-gray-200 bg-white hover:border-[#93c5fd] hover:bg-gray-50/70"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                isCorrectChoice
                                  ? "border-emerald-600 bg-emerald-600"
                                  : isWrongSelected
                                    ? "border-red-500 bg-red-500"
                                    : isSelected
                                      ? "border-[#2563eb] bg-[#2563eb]"
                                      : "border-gray-300 bg-white"
                              }`}
                            >
                              {(isSelected || isCorrectChoice) && (
                                <span className="w-1.5 h-1.5 rounded-full bg-white" />
                              )}
                            </span>

                            <span className="font-bold text-sm text-gray-900 shrink-0">
                              {optKey}.
                            </span>

                            <span className="text-xs sm:text-sm text-gray-800">
                              <MathText text={currentQuestion.options[optKey]} />
                            </span>
                          </div>

                          {isCorrectChoice && (
                            <span className="text-[11px] font-bold text-emerald-700 shrink-0">
                              ✓ Correct
                            </span>
                          )}
                          {isWrongSelected && (
                            <span className="text-[11px] font-bold text-red-600 shrink-0">
                              ✕ Incorrect
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {sessionMode === "practice" &&
                    checkingHash === currentQuestion.sourceHash && (
                      <div className="text-xs text-gray-500">
                        Checking answer...
                      </div>
                    )}

                  {/* AI Explanation dropdown — Mathematics only, strictly on explicit action in Review or post-answer Practice */}
                  {(sessionMode === "review" ||
                    (sessionMode === "practice" &&
                      Boolean(feedbackByHash[currentQuestion.sourceHash]))) &&
                    (() => {
                      const storedExplanation =
                        feedbackByHash[currentQuestion.sourceHash]
                          ?.explanation ||
                        reviewAnswersMap?.[currentQuestion.sourceHash]
                          ?.explanation ||
                        undefined;
                      const isMathSubject = currentQuestion.subject
                        .trim()
                        .toLowerCase()
                        .includes("math");

                      if (isMathSubject) {
                        return (
                          <AiExplanationDrop
                            questionKey={currentQuestion.sourceHash}
                            context={
                              sessionMode === "review" ? "review" : "practice"
                            }
                            attemptId={attemptId}
                            selectedOption={
                              selectedByHash[currentQuestion.sourceHash] ?? null
                            }
                            isAuthenticated={isAuthenticated}
                            explanationText={storedExplanation}
                          />
                        );
                      }

                      if (!storedExplanation) return null;

                      return (
                        <div className="rounded-xl border border-gray-200/90 bg-[#f8fbff] px-4 py-3 text-xs sm:text-sm text-gray-700 leading-relaxed space-y-1 shrink-0">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-[#2563eb]">
                            Explanation
                          </div>
                          <MathText text={storedExplanation} />
                        </div>
                      );
                    })()}
                </section>

                {/* Bottom Action Bar — sticky on mobile so Next/Previous stay reachable while scrolling */}
                <div className="sticky bottom-0 z-20 lg:static bg-[#f5f6f8]/95 backdrop-blur-xs lg:bg-transparent lg:backdrop-blur-none -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 py-2.5 lg:py-0 border-t border-gray-200/70 lg:border-0 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex(currentIndex - 1)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-45 text-xs sm:text-sm font-semibold text-gray-800 shadow-2xs cursor-pointer disabled:cursor-not-allowed"
                  >
                    <span aria-hidden="true">←</span>
                    <span>Previous</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleFlag(currentQuestion.sourceHash)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold shadow-2xs cursor-pointer transition-colors ${
                        isFlaggedCurrent
                          ? "border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]"
                          : "border-gray-200 bg-white hover:bg-gray-50 text-gray-800"
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill={isFlaggedCurrent ? "currentColor" : "none"}
                        stroke="currentColor"
                        strokeWidth="1.9"
                        className="w-4 h-4"
                      >
                        <path
                          d="M6.5 4.5h11a1 1 0 0 1 1 1v15l-6.5-4-6.5 4v-15a1 1 0 0 1 1-1Z"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>Review Later</span>
                    </button>

                    <button
                      type="button"
                      disabled={currentIndex >= questions.length - 1}
                      onClick={() => setCurrentIndex(currentIndex + 1)}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-45 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      <span>Next</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-gray-500 bg-white border border-gray-200 rounded-2xl">
                No questions loaded for {activeSubject}.
              </div>
            )}
          </div>
        </main>
      </div>

      <CalculatorModal
        open={calculatorOpen}
        onClose={() => setCalculatorOpen(false)}
      />

      {endConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="end-exam-warning-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-white border border-gray-200/90 shadow-2xl p-6 sm:p-7 space-y-4 animate-fade-up">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                  isRankedExam
                    ? "bg-amber-50 border-amber-200 text-amber-600"
                    : "bg-red-50 border-red-200 text-red-600"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  className="w-6 h-6"
                  aria-hidden="true"
                >
                  <path
                    d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <div className="min-w-0">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                    isRankedExam
                      ? "bg-amber-50 border-amber-200 text-amber-800"
                      : "bg-red-50 border-red-200 text-red-700"
                  }`}
                >
                  {isRankedExam
                    ? "Live Competition · Ending Submits"
                    : "Cancel Exam · Does Not Count"}
                </span>
                <h2
                  id="end-exam-warning-title"
                  className="mt-1.5 text-lg font-extrabold text-gray-900 tracking-tight"
                >
                  {isRankedExam
                    ? "End and submit this competition?"
                    : "End and cancel this exam?"}
                </h2>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
              {isRankedExam
                ? "Ending a live ranked competition immediately submits your current answers and counts toward the official leaderboard. Ranked attempts cannot be cancelled or retaken."
                : "Ending this exam will cancel your session. Your answers will be discarded and this attempt will not be graded or counted in your results. Use Submit Exam if you want your answers graded and saved."}
            </p>

            <div className="rounded-xl bg-gray-50 border border-gray-200/80 px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-gray-700">
              <span>Progress so far</span>
              <span className="tabular-nums text-gray-900">
                {totalAnsweredCount} of {totalQuestionCount} answered
              </span>
            </div>

            {cancelError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-700">
                {cancelError}
              </div>
            )}

            {isRankedExam ? (
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setEndConfirmOpen(false)}
                  className="w-full sm:flex-1 px-4 py-2.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-sm font-semibold text-gray-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Continue Exam
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setEndConfirmOpen(false);
                    if (attemptId) {
                      void submitServerAttempt();
                    } else {
                      setSessionMode("review");
                    }
                  }}
                  className="w-full sm:flex-1 px-4 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting ? "Submitting..." : "End & Submit Exam"}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2 pt-1">
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={cancelling || submitting}
                    onClick={() => setEndConfirmOpen(false)}
                    className="w-full sm:flex-1 px-4 py-2.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-sm font-semibold text-gray-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Continue Exam
                  </button>
                  <button
                    type="button"
                    disabled={cancelling || submitting}
                    onClick={() => {
                      setEndConfirmOpen(false);
                      if (attemptId) {
                        void submitServerAttempt();
                      } else {
                        setSessionMode("review");
                      }
                    }}
                    className="w-full sm:flex-1 px-4 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Submit Instead
                  </button>
                </div>
                <button
                  type="button"
                  disabled={cancelling || submitting}
                  onClick={() => void cancelServerAttempt()}
                  className="w-full px-4 py-2.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {cancelling ? "Cancelling Exam..." : "Yes, End & Cancel Exam"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
