"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { ClientQuestion } from "@/lib/question-bank";

export const NOVEL_SUBJECT_NAME = "The Lekki Headmaster";

const CHAPTER_ORDER: Array<{ key: string; title: string; subtitle: string }> = [
  { key: "Front Matter", title: "Front Matter", subtitle: "Author, publisher & book overview" },
  { key: "Chapter 1", title: "Chapter 1", subtitle: "Morning assembly breakdown at Stardom" },
  { key: "Chapter 2", title: "Chapter 2", subtitle: "Bepo's UK offer & The Lekki Headmaster" },
  { key: "Chapter 3", title: "Chapter 3", subtitle: "Japa stories, Sola & migration realities" },
  { key: "Chapter 4", title: "Chapter 4", subtitle: "The Ignatius crisis & Mr. Ayesoro" },
  { key: "Chapter 5", title: "Chapter 5", subtitle: "Staff car park & cooperative society" },
  { key: "Chapter 6", title: "Chapter 6", subtitle: "Mr. Fafore's grammar & Open Day" },
  { key: "Chapter 7", title: "Chapter 7", subtitle: "Beesway Group of School & midnight pit" },
  { key: "Chapter 8", title: "Chapter 8", subtitle: "Prefect elections, Banky & Tosh" },
  { key: "Chapter 9", title: "Chapter 9", subtitle: "Excursions, waterfalls & Badagry" },
  { key: "Chapter 10", title: "Chapter 10", subtitle: "Ibadan passport renewal & NIN delay" },
  { key: "Chapter 11", title: "Chapter 11", subtitle: "Farewell week, debate & send-off" },
  { key: "Chapter 12", title: "Chapter 12", subtitle: "Airport departure & unexpected return" },
];

interface NovelHubViewProps {
  onStartPractice: (questions: ClientQuestion[], label: string) => void;
  onBackHome: () => void;
}

function shuffleSlice<T>(items: T[], count: number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

export function NovelHubView({
  onStartPractice,
  onBackHome,
}: NovelHubViewProps) {
  const [questions, setQuestions] = useState<ClientQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/practice/questions?subject=${encodeURIComponent(NOVEL_SUBJECT_NAME)}`,
          { cache: "no-store" }
        );
        if (!res.ok) throw new Error("Failed to load novel questions.");
        const data = (await res.json()) as { questions?: ClientQuestion[] };
        if (!cancelled) {
          setQuestions(data.questions ?? []);
        }
      } catch {
        if (!cancelled) {
          setError("Unable to load 2027 JAMB Novel questions right now.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const byChapter = useMemo(() => {
    const map = new Map<string, ClientQuestion[]>();
    for (const q of questions) {
      const key = q.topic?.trim() || "General";
      const list = map.get(key) ?? [];
      list.push(q);
      map.set(key, list);
    }
    return map;
  }, [questions]);

  const totalCount = questions.length;
  const chapterCount = byChapter.size;

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top Breadcrumb */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-900 cursor-pointer"
        >
          <span aria-hidden="true">←</span>
          <span>Back to Dashboard</span>
        </button>
      </div>

      {/* Hero Card */}
      <section className="rounded-3xl bg-gradient-to-br from-[#2563eb] via-[#1d4ed8] to-[#1e3a8a] text-white p-6 sm:p-8 shadow-sm relative overflow-hidden">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[11px] font-bold uppercase tracking-wider">
              <span>2027 JAMB UTME Compulsory Novel</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              The Lekki Headmaster
            </h1>
            <p className="text-xs sm:text-sm text-blue-100 leading-relaxed">
              By <strong className="text-white">Kabir Alabi Garba</strong> ·
              Master every chapter with verified UTME-style questions, instant
              worked explanations, and the AI Tutor.
            </p>
            {!loading && totalCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-semibold text-blue-100">
                <span className="px-2.5 py-1 rounded-full bg-white/10">
                  {totalCount} Verified Questions
                </span>
                <span className="px-2.5 py-1 rounded-full bg-white/10">
                  {chapterCount} Sections (Front Matter &amp; Ch. 1–12)
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={loading || totalCount === 0}
              onClick={() =>
                onStartPractice(questions, `${NOVEL_SUBJECT_NAME} (All)`)
              }
              className="px-5 py-2.5 rounded-full bg-white hover:bg-blue-50 disabled:opacity-50 text-[#1d4ed8] text-xs sm:text-sm font-bold shadow-xs cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              Practice All Chapters →
            </button>
            <button
              type="button"
              disabled={loading || totalCount === 0}
              onClick={() =>
                onStartPractice(
                  shuffleSlice(questions, Math.min(20, totalCount)),
                  `${NOVEL_SUBJECT_NAME} (20-Q Drill)`
                )
              }
              className="px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              Quick 20-Q Drill
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm font-semibold text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-32 rounded-2xl bg-white border border-gray-200/80 skeleton-shimmer"
            />
          ))}
        </div>
      ) : totalCount === 0 ? (
        <section className="rounded-3xl bg-white border border-gray-200/80 p-8 sm:p-10 text-center space-y-2.5">
          <h2 className="text-base sm:text-lg font-bold text-gray-900">
            2027 Novel Question Bank Ready for Upload
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 max-w-md mx-auto">
            Questions for <strong>The Lekki Headmaster</strong> have not been
            imported into this database yet. Once uploaded from Scrimm Admin,
            all 12 chapters will appear right here.
          </p>
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
              Practice by Chapter
            </h2>
            <span className="text-xs text-gray-500">
              Instant feedback &amp; explanations
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {CHAPTER_ORDER.map((ch) => {
              const list = byChapter.get(ch.key) ?? [];
              if (list.length === 0) return null;
              return (
                <div
                  key={ch.key}
                  className="rounded-2xl bg-white border border-gray-200/80 hover:border-[#2563eb]/50 p-5 flex flex-col justify-between gap-4 shadow-2xs transition-all"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-gray-900">
                        {ch.title}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2563eb] text-[11px] font-bold">
                        {list.length} {list.length === 1 ? "Q" : "Qs"}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 leading-relaxed">
                      {ch.subtitle}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onStartPractice(list, `${NOVEL_SUBJECT_NAME} · ${ch.title}`)
                    }
                    className="w-full py-2 rounded-xl bg-[#eff6ff] hover:bg-[#2563eb] text-[#1d4ed8] hover:text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Practice {ch.title} →
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
