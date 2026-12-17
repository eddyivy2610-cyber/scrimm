"use client";

import React, { useMemo, useState } from "react";

export type StudyField = "science" | "arts" | "commercial";

interface FieldPreset {
  id: string;
  label: string;
  subjects: string[];
}

const COMPULSORY_SUBJECT = "English";
const MAX_SUBJECTS = 4;

const FIELD_META: Record<
  StudyField,
  {
    label: string;
    description: string;
    presets: FieldPreset[];
  }
> = {
  science: {
    label: "Science",
    description: "Engineering, Medicine, Computing & Pure Sciences",
    presets: [
      {
        id: "sci-eng",
        label: "Physical & Engineering",
        subjects: ["English", "Mathematics", "Physics", "Chemistry"],
      },
      {
        id: "sci-med",
        label: "Medical & Life Sciences",
        subjects: ["English", "Biology", "Chemistry", "Physics"],
      },
      {
        id: "sci-bio-math",
        label: "Bio-Math Track",
        subjects: ["English", "Mathematics", "Biology", "Chemistry"],
      },
    ],
  },
  arts: {
    label: "Arts",
    description: "Law, Humanities, Languages & Social Arts",
    presets: [
      {
        id: "arts-core",
        label: "Use of English (Core)",
        subjects: ["English"],
      },
      {
        id: "arts-general",
        label: "English + General Studies",
        subjects: ["English", "Biology"],
      },
    ],
  },
  commercial: {
    label: "Commercial",
    description: "Accounting, Economics, Finance & Management",
    presets: [
      {
        id: "comm-quant",
        label: "Quantitative Commercial",
        subjects: ["English", "Mathematics"],
      },
      {
        id: "comm-core",
        label: "Use of English (Core)",
        subjects: ["English"],
      },
    ],
  },
};

export interface ExamSetupSelection {
  field: StudyField;
  subjects: string[];
}

interface ExamSetupModalProps {
  open: boolean;
  availableSubjects: string[];
  initialField?: StudyField | null;
  initialCombination?: string[];
  onClose: () => void;
  onStart: (selection: ExamSetupSelection) => void;
}

export function ExamSetupModal({
  open,
  availableSubjects,
  initialField,
  initialCombination,
  onClose,
  onStart,
}: ExamSetupModalProps) {
  const [field, setField] = useState<StudyField>(initialField ?? "science");
  const [selectedExtras, setSelectedExtras] = useState<string[]>(() => {
    if (initialCombination && initialCombination.length > 0) {
      return initialCombination.filter(
        (s) => s !== COMPULSORY_SUBJECT && availableSubjects.includes(s)
      );
    }
    return ["Mathematics", "Physics", "Chemistry"].filter((s) =>
      availableSubjects.includes(s)
    );
  });

  const optionalSubjects = useMemo(
    () => availableSubjects.filter((s) => s !== COMPULSORY_SUBJECT),
    [availableSubjects]
  );

  const fieldPresets = useMemo(() => {
    return FIELD_META[field].presets.map((preset) => ({
      ...preset,
      subjects: preset.subjects.filter(
        (s) => s === COMPULSORY_SUBJECT || availableSubjects.includes(s)
      ),
    }));
  }, [field, availableSubjects]);

  if (!open) return null;

  const selectedSubjects = [COMPULSORY_SUBJECT, ...selectedExtras].slice(
    0,
    MAX_SUBJECTS
  );
  const maxExtras = MAX_SUBJECTS - 1;

  const handleFieldChange = (nextField: StudyField) => {
    setField(nextField);
    const defaultPreset = FIELD_META[nextField].presets[0];
    if (defaultPreset) {
      setSelectedExtras(
        defaultPreset.subjects
          .filter(
            (s) => s !== COMPULSORY_SUBJECT && availableSubjects.includes(s)
          )
          .slice(0, maxExtras)
      );
    }
  };

  const applyPreset = (subjects: string[]) => {
    setSelectedExtras(
      subjects
        .filter(
          (s) => s !== COMPULSORY_SUBJECT && availableSubjects.includes(s)
        )
        .slice(0, maxExtras)
    );
  };

  const toggleOptionalSubject = (subject: string) => {
    setSelectedExtras((prev) => {
      if (prev.includes(subject)) {
        return prev.filter((s) => s !== subject);
      }
      if (prev.length >= maxExtras) {
        return prev;
      }
      return [...prev, subject];
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl border border-gray-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#eff6ff] to-[#dbeafe] border-b border-[#bfdbfe] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-gray-900">
              Mock Exam Setup
            </h2>
            <p className="text-xs text-gray-600 mt-0.5">
              Choose your field and up to 4 subjects (Use of English is
              compulsory)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup"
            className="w-8 h-8 rounded-full bg-white/80 hover:bg-white text-gray-600 hover:text-gray-900 flex items-center justify-center text-sm font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75dvh] overflow-y-auto">
          {/* 1. Field of Study */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500">
              1. Select Your Field
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {(["science", "arts", "commercial"] as const).map((f) => {
                const active = field === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => handleFieldChange(f)}
                    className={`px-3 py-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                      active
                        ? "border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8] font-bold shadow-2xs"
                        : "border-gray-200 bg-white text-gray-700 hover:border-[#93c5fd] font-semibold"
                    }`}
                  >
                    <div className="text-xs sm:text-sm">
                      {FIELD_META[f].label}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-gray-500">
              {FIELD_META[field].description}
            </p>
          </div>

          {/* 2. Suggested Combinations */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-gray-500">
              2. Quick Combination Presets
            </div>
            <div className="flex flex-wrap gap-2">
              {fieldPresets.map((preset) => {
                const isExact =
                  preset.subjects.length === selectedSubjects.length &&
                  preset.subjects.every((s) => selectedSubjects.includes(s));
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.subjects)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      isExact
                        ? "bg-[#2563eb] border-[#2563eb] text-white"
                        : "bg-white border-gray-200 text-gray-700 hover:border-[#93c5fd] hover:bg-[#eff6ff]"
                    }`}
                  >
                    {preset.label} ({preset.subjects.length})
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Subject Selection (4 max) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                3. Subject Combination
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#eff6ff] text-[#1d4ed8] text-xs font-bold">
                {selectedSubjects.length} / {MAX_SUBJECTS} Selected
              </span>
            </div>

            <div className="space-y-2">
              {/* Compulsory Use of English */}
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[#2563eb] bg-[#eff6ff]/70">
                <div className="flex items-center gap-2.5">
                  <span className="w-4 h-4 rounded bg-[#2563eb] text-white flex items-center justify-center text-[10px] font-bold">
                    ✓
                  </span>
                  <span className="text-sm font-bold text-gray-900">
                    Use of English
                  </span>
                </div>
                <span className="text-[11px] font-bold text-[#1d4ed8] bg-white px-2.5 py-0.5 rounded-full border border-[#bfdbfe]">
                  Compulsory
                </span>
              </div>

              {/* Optional Available Subjects */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {optionalSubjects.map((subject) => {
                  const checked = selectedExtras.includes(subject);
                  const limitReached =
                    !checked && selectedExtras.length >= maxExtras;
                  return (
                    <button
                      key={subject}
                      type="button"
                      disabled={limitReached}
                      onClick={() => toggleOptionalSubject(subject)}
                      className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition-all ${
                        checked
                          ? "border-[#2563eb] bg-[#eff6ff] text-gray-900 cursor-pointer"
                          : limitReached
                            ? "border-gray-100 bg-gray-50 text-gray-400 cursor-not-allowed"
                            : "border-gray-200 bg-white text-gray-800 hover:border-[#93c5fd] cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] font-bold ${
                            checked
                              ? "bg-[#2563eb] border-[#2563eb] text-white"
                              : "border-gray-300 bg-white"
                          }`}
                        >
                          {checked ? "✓" : ""}
                        </span>
                        <span className="text-sm font-semibold">{subject}</span>
                      </div>
                      <span className="text-[11px] text-gray-500">
                        {checked ? "Included" : "Optional"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full border border-gray-200 bg-white hover:bg-gray-100 text-xs font-semibold text-gray-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onStart({ field, subjects: selectedSubjects })}
            className="px-6 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer transition-colors"
          >
            Start Mock Exam ({selectedSubjects.length}{" "}
            {selectedSubjects.length === 1 ? "Subject" : "Subjects"}) →
          </button>
        </div>
      </div>
    </div>
  );
}
