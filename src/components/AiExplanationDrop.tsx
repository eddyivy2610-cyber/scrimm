"use client";

import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import { MathText } from "@/components/MathText";

const MAX_FOLLOWUP_TURNS = 3;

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
  mode: "standard" | "simplify";
  text: string;
  streaming: boolean;
  error: string | null;
  cacheHit: boolean;
  model: string | null;
  flagged: boolean;
}

interface FollowUpTurn {
  role: "user" | "assistant";
  content: string;
}

interface FollowUpState {
  questionKey: string;
  messages: FollowUpTurn[];
  streaming: boolean;
  error: string | null;
}

/**
 * Collapsible AI Explanation card — rendered ONLY for Mathematics in Review / Practice
 * feedback mode, never during live mock/ranked exams. Strictly action-triggered.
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
  const [followUpState, setFollowUpState] = useState<FollowUpState | null>(null);
  const [followUpDraft, setFollowUpDraft] = useState<{
    key: string;
    value: string;
  }>({ key: questionKey, value: "" });
  const followUpInput =
    followUpDraft.key === questionKey ? followUpDraft.value : "";
  const setFollowUpInput = (value: string) =>
    setFollowUpDraft({ key: questionKey, value });
  const abortRef = useRef<AbortController | null>(null);
  const followUpAbortRef = useRef<AbortController | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isOpen = openKey === questionKey;
  const activeState =
    streamState && streamState.questionKey === questionKey ? streamState : null;
  const activeFollowUp =
    followUpState && followUpState.questionKey === questionKey
      ? followUpState
      : null;

  const userTurnsUsed = (activeFollowUp?.messages ?? []).filter(
    (m) => m.role === "user"
  ).length;
  const remainingTurns = Math.max(0, MAX_FOLLOWUP_TURNS - userTurnsUsed);

  useEffect(() => {
    if (isOpen) {
      window.requestAnimationFrame(() => {
        containerRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      });
    }
  }, [isOpen, activeState?.text, activeState?.error, activeFollowUp?.messages.length]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      followUpAbortRef.current?.abort();
    };
  }, [questionKey]);

  const fetchExplanation = async (mode: "standard" | "simplify" = "standard") => {
    if (!isAuthenticated) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStreamState({
      questionKey,
      mode,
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
          mode,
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
          mode,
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
          mode,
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
          mode,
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
        mode,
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
        mode,
        text: "",
        streaming: false,
        error: "Network error while streaming AI explanation. Please try again.",
        cacheHit: false,
        model: null,
        flagged: false,
      });
    }
  };

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = followUpInput.trim();
    if (
      !isAuthenticated ||
      !trimmed ||
      remainingTurns <= 0 ||
      activeFollowUp?.streaming
    ) {
      return;
    }

    const priorMessages = activeFollowUp?.messages ?? [];
    const nextWithUser: FollowUpTurn[] = [
      ...priorMessages,
      { role: "user", content: trimmed },
    ];

    setFollowUpInput("");
    setFollowUpState({
      questionKey,
      messages: [...nextWithUser, { role: "assistant", content: "" }],
      streaming: true,
      error: null,
    });

    followUpAbortRef.current?.abort();
    const controller = new AbortController();
    followUpAbortRef.current = controller;

    try {
      const res = await fetch("/api/ai/explain/followup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceHash: questionKey,
          context,
          attemptId: attemptId ?? undefined,
          selectedOption: selectedOption ?? undefined,
          previousExplanation: activeState?.text || explanationText || undefined,
          history: priorMessages,
          message: trimmed,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        let message = "Unable to answer follow-up question right now.";
        try {
          const json = (await res.json()) as { error?: string };
          if (json.error) message = json.error;
        } catch {
          // ignore non-JSON
        }
        setFollowUpState({
          questionKey,
          messages: priorMessages,
          streaming: false,
          error: message,
        });
        setFollowUpInput(trimmed);
        return;
      }

      if (!res.body) {
        const text = await res.text();
        setFollowUpState({
          questionKey,
          messages: [...nextWithUser, { role: "assistant", content: text }],
          streaming: false,
          error: null,
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let reply = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        reply += decoder.decode(value, { stream: true });
        setFollowUpState({
          questionKey,
          messages: [...nextWithUser, { role: "assistant", content: reply }],
          streaming: true,
          error: null,
        });
      }

      setFollowUpState({
        questionKey,
        messages: [...nextWithUser, { role: "assistant", content: reply }],
        streaming: false,
        error: null,
      });
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setFollowUpState({
        questionKey,
        messages: priorMessages,
        streaming: false,
        error: "Network error while answering follow-up. Please try again.",
      });
      setFollowUpInput(trimmed);
    }
  };

  const toggleOpen = () => {
    if (isOpen) {
      abortRef.current?.abort();
      followUpAbortRef.current?.abort();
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
            {activeState?.mode === "simplify" && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                Simplified
              </span>
            )}
            {activeState?.cacheHit && (
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#2563eb] text-[10px] font-semibold">
                Saved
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
        <div className="px-4 pb-4 pt-2.5 border-t border-gray-100 bg-[#f8fbff] text-xs sm:text-sm text-gray-700 leading-relaxed space-y-3">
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
                onClick={() => void fetchExplanation(activeState.mode)}
                className="px-3 py-1 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold cursor-pointer"
              >
                Retry AI Explanation
              </button>
            </div>
          ) : activeState?.text ? (
            <div className="space-y-3">
              <div className="space-y-1.5 whitespace-pre-line">
                <MathText text={activeState.text} />
                {activeState.streaming && (
                  <span
                    aria-label="Streaming"
                    className="inline-block w-1.5 h-4 bg-[#2563eb] align-middle ml-1 animate-pulse"
                  />
                )}
              </div>

              {!activeState.streaming && (
                <>
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-blue-100/80">
                    <button
                      type="button"
                      onClick={() => void fetchExplanation("simplify")}
                      className="px-3 py-1.5 rounded-lg border border-[#2563eb]/30 bg-white hover:bg-blue-50 text-[#2563eb] text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Simplify more
                    </button>
                    {activeState.mode === "simplify" && (
                      <button
                        type="button"
                        onClick={() => void fetchExplanation("standard")}
                        className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Standard steps
                      </button>
                    )}
                  </div>

                  {/* Single-question follow-up chat (capped at 3 messages) */}
                  <div className="pt-2.5 border-t border-blue-100/80 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
                        Ask a follow-up about this question
                      </span>
                      <span className="text-[11px] font-semibold text-gray-500">
                        {userTurnsUsed}/{MAX_FOLLOWUP_TURNS} used
                      </span>
                    </div>

                    {activeFollowUp && activeFollowUp.messages.length > 0 && (
                      <div className="space-y-2">
                        {activeFollowUp.messages.map((msg, i) => (
                          <div
                            key={i}
                            className={
                              msg.role === "user"
                                ? "ml-6 rounded-xl bg-[#2563eb] text-white px-3 py-2 text-xs"
                                : "mr-4 rounded-xl bg-white border border-gray-200/80 px-3 py-2 text-xs text-gray-800 whitespace-pre-line"
                            }
                          >
                            {msg.role === "user" ? (
                              msg.content
                            ) : msg.content ? (
                              <MathText text={msg.content} />
                            ) : (
                              <span className="text-[#2563eb] font-medium">
                                Thinking...
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {activeFollowUp?.error && (
                      <p className="text-xs text-red-600 font-medium">
                        {activeFollowUp.error}
                      </p>
                    )}

                    {remainingTurns > 0 ? (
                      <form
                        onSubmit={(e) => void handleSendFollowUp(e)}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={followUpInput}
                          onChange={(e) => setFollowUpInput(e.target.value)}
                          maxLength={500}
                          disabled={Boolean(activeFollowUp?.streaming)}
                          placeholder="e.g. Why did we divide by 2 in Step 2?"
                          className="flex-1 min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#2563eb]/30 focus:border-[#2563eb] disabled:opacity-60"
                        />
                        <button
                          type="submit"
                          disabled={
                            !followUpInput.trim() ||
                            Boolean(activeFollowUp?.streaming)
                          }
                          className="px-3.5 py-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed shrink-0"
                        >
                          {activeFollowUp?.streaming ? "..." : "Ask"}
                        </button>
                      </form>
                    ) : (
                      <p className="text-[11px] text-gray-500 font-medium">
                        Follow-up limit reached ({MAX_FOLLOWUP_TURNS}/
                        {MAX_FOLLOWUP_TURNS}) for this question.
                      </p>
                    )}
                  </div>
                </>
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
                    : "Click below to generate a step-by-step AI explanation."}
                </span>
                <button
                  type="button"
                  onClick={() => void fetchExplanation("standard")}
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
