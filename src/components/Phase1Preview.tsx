"use client";

import React, { useEffect, useMemo, useState } from "react";
import { MathText } from "@/components/MathText";
import type { OptionKey } from "@/models/Question";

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
  summary: PreviewInspectionSummary;
  questionsBySubject: Record<string, PreviewQuestion[]>;
  subjects: string[];
  initialSubject?: string;
  onBackHome?: () => void;
}

const OPTION_LIST: OptionKey[] = ["A", "B", "C", "D"];

export function Phase1Preview({
  summary,
  questionsBySubject,
  subjects,
  initialSubject,
  onBackHome,
}: Phase1PreviewProps) {
  const [activeSubject, setActiveSubject] = useState<string>(
    initialSubject && subjects.includes(initialSubject)
      ? initialSubject
      : (subjects[0] ?? "English")
  );
  const [indexBySubject, setIndexBySubject] = useState<Record<string, number>>(
    {}
  );
  const [selectedByHash, setSelectedByHash] = useState<
    Record<string, OptionKey>
  >({});
  const [showInspector, setShowInspector] = useState(true);

  const questions = useMemo(
    () => questionsBySubject[activeSubject] ?? [],
    [questionsBySubject, activeSubject]
  );
  const currentIndex = indexBySubject[activeSubject] ?? 0;
  const currentQuestion = questions[currentIndex];

  const attemptedInSubject = useMemo(() => {
    let count = 0;
    for (const q of questions) {
      if (selectedByHash[q.sourceHash]) count++;
    }
    return count;
  }, [questions, selectedByHash]);

  const setCurrentIndex = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= questions.length) return;
    setIndexBySubject((prev) => ({ ...prev, [activeSubject]: nextIdx }));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const key = e.key.toUpperCase();
      if (key === "N") {
        setIndexBySubject((prev) => {
          const cur = prev[activeSubject] ?? 0;
          return cur + 1 < questions.length
            ? { ...prev, [activeSubject]: cur + 1 }
            : prev;
        });
      } else if (key === "P") {
        setIndexBySubject((prev) => {
          const cur = prev[activeSubject] ?? 0;
          return cur > 0 ? { ...prev, [activeSubject]: cur - 1 } : prev;
        });
      } else if (
        (key === "A" || key === "B" || key === "C" || key === "D") &&
        currentQuestion
      ) {
        setSelectedByHash((prev) => ({
          ...prev,
          [currentQuestion.sourceHash]: key as OptionKey,
        }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeSubject, questions.length, currentQuestion]);

  return (
    <div className="min-h-screen bg-white text-gray-900 flex flex-col">
      {/* Classic JAMB CBT Green Top Header */}
      <header className="bg-[#32681d] text-white px-3 sm:px-6 py-2.5 shadow-sm">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white/15 border border-white/30 flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                className="w-6 h-6 text-white"
                aria-hidden="true"
              >
                <path d="M12 12a4.5 4.5 0 1 0-4.5-4.5A4.5 4.5 0 0 0 12 12Zm0 2c-4.42 0-8 2.24-8 5v1h16v-1c0-2.76-3.58-5-8-5Z" />
              </svg>
            </div>
            <div className="truncate">
              <div className="text-xs sm:text-sm font-bold tracking-wide uppercase">
                CANDIDATE PREVIEW
              </div>
              <div className="text-[11px] text-lime-100 hidden sm:block">
                JAMB UTME CBT · Phase 1 Mock Dataset
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="bg-white/15 hover:bg-white/25 transition-colors text-white font-semibold text-xs sm:text-sm px-3 sm:px-4 py-1.5 rounded-full cursor-pointer"
              >
                ← Home
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowInspector((v) => !v)}
              className="bg-[#9f3318] hover:bg-[#872912] transition-colors text-white font-semibold text-xs sm:text-sm px-4 sm:px-6 py-1.5 rounded-full shadow-inner cursor-pointer"
            >
              {showInspector ? "Hide Data Report" : "Data Report"}
            </button>
          </div>

          <div
            className="flex items-center bg-[#ee4216] border-2 border-[#b91c1c] rounded-full px-3 sm:px-4 py-1 font-mono font-bold text-xs sm:text-sm tracking-wider shadow-sm shrink-0"
            title="Mock timer preview (active in Phase 3)"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white/90 mr-2 hidden sm:inline-block" />
            02:00:00
          </div>
        </div>
      </header>

      {/* Subject Tabs Strip */}
      <nav
        aria-label="Subject tabs"
        className="border-b border-[#32681d]/40 bg-white px-3 sm:px-6 pt-3"
      >
        <div className="max-w-6xl mx-auto flex items-end gap-1 overflow-x-auto">
          {subjects.map((subject) => {
            const isActive = subject === activeSubject;
            return (
              <button
                key={subject}
                type="button"
                onClick={() => setActiveSubject(subject)}
                className={`px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer rounded-t-md ${
                  isActive
                    ? "bg-[#2b5e18] text-white shadow-sm"
                    : "text-gray-700 hover:text-[#2b5e18] hover:bg-green-50"
                }`}
              >
                {subject} ({questionsBySubject[subject]?.length ?? 0})
              </button>
            );
          })}
        </div>
      </nav>

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 space-y-4">
        {/* Phase 1 Inspection & MongoDB Status Card */}
        {showInspector && (
          <section className="border border-gray-200 rounded-md bg-gray-50 p-3 sm:p-4 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-200">
              <div>
                <h1 className="font-bold text-gray-900">
                  Phase 1 — /data Inspection &amp; Schema Status
                </h1>
                <p className="text-gray-600 text-xs">
                  Using mock JAMB dataset in <code>/data</code>. Keys{" "}
                  <kbd className="px-1 py-0.5 bg-white border rounded text-[11px]">
                    A-D
                  </kbd>
                  ,{" "}
                  <kbd className="px-1 py-0.5 bg-white border rounded text-[11px]">
                    N
                  </kbd>
                  ,{" "}
                  <kbd className="px-1 py-0.5 bg-white border rounded text-[11px]">
                    P
                  </kbd>{" "}
                  navigate preview.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-green-100 text-[#255015] font-semibold text-xs">
                  {summary.validCount}/{summary.totalScanned} Valid Questions
                </span>
                <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 font-semibold text-xs">
                  {summary.passageCount} Passages
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full font-semibold text-xs ${
                    summary.errorCount === 0
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {summary.errorCount} Errors
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full font-semibold text-xs ${
                    summary.dbConfigured
                      ? "bg-green-100 text-green-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {summary.dbConfigured
                    ? `Atlas Connected (${summary.dbQuestionCount ?? 0} in DB)`
                    : "MONGODB_URI not set"}
                </span>
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-5 gap-2">
              {Object.entries(summary.bySubject).map(([subj, info]) => (
                <div
                  key={subj}
                  className="bg-white border border-gray-200 rounded px-2.5 py-1.5"
                >
                  <div className="font-semibold text-gray-800">{subj}</div>
                  <div className="text-xs text-gray-600">
                    {info.total} Qs ·{" "}
                    {Object.keys(info.years).sort().join(", ")}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Question Area */}
        {currentQuestion ? (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-gray-800">
                <span className="text-[#32681d]">▾</span>
                <span>
                  Question {currentIndex + 1}/{questions.length}
                </span>
                <span className="text-xs font-normal px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                  {currentQuestion.year} · {currentQuestion.topic || "General"}
                </span>
              </div>
              <span className="text-xs text-gray-500">
                ID: {currentQuestion.sourceId ?? currentQuestion.sourceHash.slice(0, 8)}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {currentQuestion.passageBody && (
                <aside className="lg:col-span-5 border border-green-200 bg-green-50/40 rounded-md p-4 text-sm leading-relaxed text-gray-800 max-h-80 lg:max-h-[420px] overflow-y-auto">
                  {currentQuestion.passageTitle && (
                    <h2 className="font-bold text-[#255015] mb-2">
                      {currentQuestion.passageTitle}
                    </h2>
                  )}
                  <p className="whitespace-pre-line">
                    {currentQuestion.passageBody}
                  </p>
                </aside>
              )}

              <div
                className={`${
                  currentQuestion.passageBody ? "lg:col-span-7" : "lg:col-span-12"
                } space-y-3`}
              >
                {currentQuestion.instruction && (
                  <p className="text-sm italic text-gray-600">
                    {currentQuestion.instruction}
                  </p>
                )}

                <div className="text-sm sm:text-base text-gray-900 leading-relaxed">
                  <MathText text={currentQuestion.prompt} />
                </div>

                {currentQuestion.imageUrl && (
                  <div className="my-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentQuestion.imageUrl}
                      alt={`Diagram for ${currentQuestion.subject} question ${currentIndex + 1}`}
                      className="max-w-full sm:max-w-sm rounded border border-gray-200 bg-white p-1"
                    />
                  </div>
                )}

                <div className="space-y-2.5 pt-1">
                  {OPTION_LIST.map((optKey) => {
                    const isSelected =
                      selectedByHash[currentQuestion.sourceHash] === optKey;
                    return (
                      <button
                        key={optKey}
                        type="button"
                        onClick={() =>
                          setSelectedByHash((prev) => ({
                            ...prev,
                            [currentQuestion.sourceHash]: optKey,
                          }))
                        }
                        className={`w-full text-left flex items-start gap-3 px-3 py-2 rounded border transition-colors cursor-pointer ${
                          isSelected
                            ? "border-[#32681d] bg-green-50/70"
                            : "border-transparent hover:bg-gray-50"
                        }`}
                      >
                        <span className="font-bold text-sm text-gray-800 w-4 shrink-0 pt-0.5">
                          {optKey}
                        </span>
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected
                              ? "border-[#32681d] bg-[#32681d]"
                              : "border-gray-500 bg-white"
                          }`}
                        >
                          {isSelected && (
                            <span className="w-2 h-2 rounded-full bg-white" />
                          )}
                        </span>
                        <span className="text-sm sm:text-base text-gray-800">
                          <MathText text={currentQuestion.options[optKey]} />
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Previous / Next Controls matching screenshot */}
                <div className="flex items-center gap-2 pt-3">
                  <button
                    type="button"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex(currentIndex - 1)}
                    className="bg-[#1a56db] hover:bg-blue-700 disabled:opacity-45 text-white text-xs sm:text-sm font-medium px-5 py-1.5 rounded-full cursor-pointer disabled:cursor-not-allowed"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={currentIndex >= questions.length - 1}
                    onClick={() => setCurrentIndex(currentIndex + 1)}
                    className="bg-[#249b4e] hover:bg-emerald-700 disabled:opacity-45 text-white text-xs sm:text-sm font-medium px-6 py-1.5 rounded-full cursor-pointer disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Question Grid matching screenshot */}
            <div className="pt-2">
              <div className="inline-block bg-[#595959] text-white text-xs font-semibold px-3 py-1 rounded-t">
                Attempted {attemptedInSubject}/{questions.length}
              </div>
              <div className="border border-gray-300 p-2 bg-white grid grid-cols-10 sm:grid-cols-[repeat(19,minmax(0,1fr))] gap-1">
                {questions.map((q, idx) => {
                  const isCurrent = idx === currentIndex;
                  const isAttempted = Boolean(selectedByHash[q.sourceHash]);
                  return (
                    <button
                      key={q.sourceHash}
                      type="button"
                      onClick={() => setCurrentIndex(idx)}
                      className={`h-8 text-xs font-medium border rounded-[2px] cursor-pointer transition-colors ${
                        isCurrent
                          ? "border-2 border-[#1a56db] bg-blue-50 text-[#1a56db] font-bold"
                          : isAttempted
                            ? "border-[#32681d] bg-[#32681d] text-white"
                            : "border-gray-300 bg-white text-gray-700 hover:bg-gray-100"
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        ) : (
          <div className="p-8 text-center text-gray-500 border rounded">
            No questions loaded for {activeSubject}.
          </div>
        )}
      </main>
    </div>
  );
}
