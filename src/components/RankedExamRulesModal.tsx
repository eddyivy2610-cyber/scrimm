"use client";

import React, { useMemo, useState } from "react";
import type { SittingType } from "@/models/ExamWindow";

interface RankedExamRulesModalProps {
  open: boolean;
  title: string;
  sitting: SittingType;
  durationMinutes: number;
  availableSubjects: string[];
  loading?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirmStart: (selectedSubjects?: string[]) => void;
}

export function RankedExamRulesModal({
  open,
  title,
  sitting,
  durationMinutes,
  availableSubjects,
  loading = false,
  error = null,
  onClose,
  onConfirmStart,
}: RankedExamRulesModalProps) {
  const needsSubjectPicker = availableSubjects.length > 4;
  const selectableElectives = useMemo(
    () => availableSubjects.filter((s) => s !== "English"),
    [availableSubjects]
  );

  const [electives, setElectives] = useState<string[]>(() =>
    selectableElectives.slice(0, 3)
  );
  const [rulesAccepted, setRulesAccepted] = useState(false);

  if (!open) return null;

  const toggleElective = (subject: string) => {
    setElectives((prev) => {
      if (prev.includes(subject)) {
        return prev.filter((s) => s !== subject);
      }
      if (prev.length >= 3) return prev;
      return [...prev, subject];
    });
  };

  const canStart =
    rulesAccepted && (!needsSubjectPicker || electives.length === 3) && !loading;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ranked-rules-title"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white border border-gray-200/90 shadow-2xl p-6 sm:p-7 space-y-5 animate-fade-up">
        <div className="space-y-1">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#eff6ff] border border-[#bfdbfe] text-[#1d4ed8] text-[11px] font-bold uppercase">
            {sitting} Sitting · {durationMinutes} mins
          </span>
          <h2
            id="ranked-rules-title"
            className="text-lg sm:text-xl font-extrabold text-gray-900 tracking-tight"
          >
            {title}
          </h2>
          <p className="text-xs sm:text-sm text-gray-500">
            Review the competition rules before starting. Your attempt starts immediately on confirmation.
          </p>
        </div>

        {needsSubjectPicker && (
          <div className="space-y-2.5 rounded-2xl bg-gray-50 border border-gray-200/80 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-900">
                Select Your 4 Subjects (Locked at Start)
              </span>
              <span className="text-[11px] font-semibold text-[#2563eb]">
                {1 + electives.length} / 4 selected
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#2563eb] text-white text-xs font-bold">
                English (Compulsory)
              </span>
              {selectableElectives.map((subj) => {
                const selected = electives.includes(subj);
                const disabled = !selected && electives.length >= 3;
                return (
                  <button
                    key={subj}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleElective(subj)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      selected
                        ? "bg-[#eff6ff] border-[#2563eb] text-[#1d4ed8]"
                        : "bg-white border-gray-200 text-gray-700 hover:border-gray-300"
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <ul className="space-y-2 text-xs sm:text-sm text-gray-700 bg-[#f8fafc] border border-gray-200/80 rounded-2xl p-4">
          <li>• <strong>1 official attempt</strong> is consumed as soon as you start.</li>
          <li>• The <strong>timer runs on the server</strong> and auto-submits at deadline.</li>
          <li>• <strong>Ending the exam submits</strong> your current answers (cannot cancel or retake).</li>
          <li>• Tab switching is monitored for fairness review; your <strong>display name</strong> appears on the leaderboard.</li>
        </ul>

        <label className="flex items-start gap-2.5 cursor-pointer text-xs sm:text-sm text-gray-700">
          <input
            type="checkbox"
            checked={rulesAccepted}
            onChange={(e) => setRulesAccepted(e.target.checked)}
            className="mt-0.5 rounded border-gray-300 text-[#2563eb] focus:ring-[#2563eb]"
          />
          <span>
            I have read and accept the live competition rules and understand my attempt starts immediately.
          </span>
        </label>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="w-full sm:flex-1 px-4 py-2.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-sm font-semibold text-gray-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canStart}
            onClick={() =>
              onConfirmStart(
                needsSubjectPicker ? ["English", ...electives] : undefined
              )
            }
            className="w-full sm:flex-1 px-4 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
          >
            {loading ? "Starting Competition..." : "Start Live Competition"}
          </button>
        </div>
      </div>
    </div>
  );
}
