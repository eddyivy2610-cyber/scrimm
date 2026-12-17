"use client";

import Link from "next/link";
import React, { useState } from "react";
import { MathText } from "@/components/MathText";

interface AiExplanationDropProps {
  questionKey: string;
  explanationText?: string;
  isAuthenticated?: boolean;
}

/**
 * Collapsible AI Explanation card — rendered ONLY in Review / Practice feedback mode,
 * never during live mock/test sessions. Requires a signed-in account to expand.
 */
export function AiExplanationDrop({
  questionKey,
  explanationText,
  isAuthenticated = false,
}: AiExplanationDropProps) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const isOpen = openKey === questionKey;

  const toggleOpen = () => {
    setOpenKey((prev) => (prev === questionKey ? null : questionKey));
  };

  return (
    <div className="rounded-xl border border-gray-200/90 bg-white shadow-2xs overflow-hidden">
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={isOpen}
        className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 hover:bg-gray-50/70 transition-colors cursor-pointer"
      >
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <svg
              viewBox="0 0 24 24"
              fill="#facc15"
              className="w-4 h-4 shrink-0"
              aria-hidden="true"
            >
              <path d="M10 2.5 11.7 7.3 16.5 9l-4.8 1.7L10 15.5l-1.7-4.8L3.5 9l4.8-1.7L10 2.5Zm8.5 10.5.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6Z" />
            </svg>
            <span className="text-sm font-bold text-gray-900">
              AI Explanation
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#facc15] text-gray-900 text-[11px] font-bold leading-none">
              Beta
            </span>
          </div>
          <p className="text-xs text-gray-500 truncate">
            {isAuthenticated
              ? "Tap to view a step-by-step explanation for this question..."
              : "Sign in to view step-by-step AI explanations..."}
          </p>
        </div>

        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          className={`w-4 h-4 text-gray-600 shrink-0 transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {isOpen && (
        <div className="px-4 pb-4 pt-2 border-t border-gray-100 bg-[#f8fbff] text-xs sm:text-sm text-gray-700 leading-relaxed">
          {!isAuthenticated ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-gray-600">
                Create a free account or sign in to unlock AI explanations in
                Practice &amp; Review mode.
              </span>
              <Link
                href="/auth"
                className="px-4 py-1.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold shrink-0"
              >
                Login / Sign Up →
              </Link>
            </div>
          ) : explanationText ? (
            <MathText text={explanationText} />
          ) : (
            <p className="text-gray-600">
              Step-by-step AI explanations stream live here once connected to
              the server AI service.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
