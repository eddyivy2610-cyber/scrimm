"use client";

import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import { MathText } from "@/components/MathText";

interface AiExplanationDropProps {
  questionKey: string;
  context: "practice" | "review";
  attemptId?: string | null;
  selectedOption?: string | null;
  explanationText?: string;
  isAuthenticated?: boolean;
}

interface StreamState {
  questionKey: string;
  text: string;
  streaming: boolean;
  error: string | null;
  cacheHit: boolean;
  model: string | null;
  flagged: boolean;
}

/**
 * Collapsible AI Explanation card — rendered ONLY in Review / Practice feedback mode,
 * never during live mock/ranked exams. Streams live from POST /api/ai/explain.
 */
export function AiExplanationDrop({
  questionKey,
  context,
  attemptId = null,
  selectedOption = null,
  explanationText,
  isAuthenticated = false,
}: AiExplanationDropProps) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [streamState, setStreamState] = useState<StreamState | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isOpen = openKey === questionKey;
  const activeState =
    streamState && streamState.questionKey === questionKey ? streamState : null;

  useEffect(() => {
    if (isOpen) {
      window.requestAnimationFrame(() => {
        containerRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      });
    }
  }, [isOpen, activeState?.text, activeState?.error]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, [questionKey]);

  const fetchExplanation = async () => {
    if (!isAuthenticated) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStreamState({
      questionKey,
      text: "",
      streaming: true,
      error: null,
      cacheHit: false,
      model: null,
      flagged: false,
    });

    try {
      const res = await fetch("/api/ai/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceHash: questionKey,
          context,
          attemptId: attemptId ?? undefined,
          selectedOption: selectedOption ?? undefined,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        let message = "Unable to generate AI explanation right now.";
        try {
          const json = (await res.json()) as { error?: string };
          if (json.error) message = json.error;
        } catch {
          // ignore non-JSON error
        }
        setStreamState({
          questionKey,
          text: "",
          streaming: false,
          error: message,
          cacheHit: false,
          model: null,
          flagged: false,
        });
        return;
      }

      const cacheHit = res.headers.get("X-AI-Cache") === "HIT";
      const model = res.headers.get("X-AI-Model");
      const flaggedHeader = res.headers.get("X-AI-Flagged") === "1";

      if (!res.body) {
        const fullText = await res.text();
        setStreamState({
          questionKey,
          text: fullText,
          streaming: false,
          error: null,
          cacheHit,
          model,
          flagged:
            flaggedHeader || fullText.includes("flagged for admin review"),
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });
        setStreamState({
          questionKey,
          text: accumulated,
          streaming: true,
          error: null,
          cacheHit,
          model,
          flagged:
            flaggedHeader || accumulated.includes("flagged for admin review"),
        });
      }

      setStreamState({
        questionKey,
        text: accumulated,
        streaming: false,
        error: null,
        cacheHit,
        model,
        flagged:
          flaggedHeader || accumulated.includes("flagged for admin review"),
      });
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setStreamState({
        questionKey,
        text: "",
        streaming: false,
        error: "Network error while streaming AI explanation. Please try again.",
        cacheHit: false,
        model: null,
        flagged: false,
      });
    }
  };

  const toggleOpen = () => {
    if (isOpen) {
      abortRef.current?.abort();
      setOpenKey(null);
      return;
    }
    // Expand only — never auto-fetch AI in the background; wait for explicit button click
    setOpenKey(questionKey);
  };

  return (
    <div
      ref={containerRef}
      className="rounded-xl border border-gray-200/90 bg-white shadow-2xs overflow-hidden shrink-0"
    >
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={isOpen}
        className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 hover:bg-gray-50/70 transition-colors cursor-pointer"
      >
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <svg
              viewBox="0 0 24 24"
              fill="#facc15"
              className="w-4 h-4 shrink-0"
              aria-hidden="true"
            >
              <path d="M10 2.5 11.7 7.3 16.5 9l-4.8 1.7L10 15.5l-1.7-4.8L3.5 9l4.8-1.7L10 2.5Zm8.5 10.5.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6Z" />
            </svg>
            <span className="text-sm font-bold text-gray-900">
              Explain with AI
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#facc15] text-gray-900 text-[11px] font-bold leading-none">
              Beta
            </span>
            {activeState?.cacheHit && (
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#2563eb] text-[10px] font-semibold">
                Cached
              </span>
            )}
            {activeState?.flagged && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                Flagged for Admin Review
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 truncate">
            {isAuthenticated
              ? "Open to view worked solution or request an AI step-by-step breakdown..."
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
        <div className="px-4 pb-4 pt-2.5 border-t border-gray-100 bg-[#f8fbff] text-xs sm:text-sm text-gray-700 leading-relaxed space-y-2">
          {!isAuthenticated ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-gray-600">
                Create a free account or sign in to unlock live AI explanations
                in Practice &amp; Review mode.
              </span>
              <Link
                href="/auth"
                className="px-4 py-1.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold shrink-0"
              >
                Login / Sign Up →
              </Link>
            </div>
          ) : activeState?.error ? (
            <div className="space-y-2">
              <p className="text-red-600 font-medium">{activeState.error}</p>
              {explanationText && (
                <div className="pt-2 border-t border-blue-100 text-gray-700">
                  <div className="text-[11px] font-semibold text-gray-500 mb-1">
                    Stored Note
                  </div>
                  <MathText text={explanationText} />
                </div>
              )}
              <button
                type="button"
                onClick={() => void fetchExplanation()}
                className="px-3 py-1 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold cursor-pointer"
              >
                Retry AI Explanation
              </button>
            </div>
          ) : activeState?.text ? (
            <div className="space-y-1.5 whitespace-pre-line">
              <MathText text={activeState.text} />
              {activeState.streaming && (
                <span
                  aria-label="Streaming"
                  className="inline-block w-1.5 h-4 bg-[#2563eb] align-middle ml-1 animate-pulse"
                />
              )}
            </div>
          ) : activeState?.streaming ? (
            <div className="flex items-center gap-2 text-xs text-[#2563eb] font-medium">
              <span className="w-2 h-2 rounded-full bg-[#2563eb] animate-ping" />
              Generating step-by-step explanation...
            </div>
          ) : (
            <div className="space-y-3">
              {explanationText && (
                <div className="space-y-1 text-gray-700">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Worked Solution
                  </div>
                  <MathText text={explanationText} />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-gray-600">
                  {explanationText
                    ? "Need a deeper step-by-step walkthrough?"
                    : "Click below to generate a step-by-step Math explanation."}
                </span>
                <button
                  type="button"
                  onClick={() => void fetchExplanation()}
                  className="px-3.5 py-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  Explain with AI
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
