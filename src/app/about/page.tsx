import Link from "next/link";
import React from "react";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";

const FEATURES = [
  {
    step: "01",
    title: "Practice Past Questions by Year",
    description:
      "Browse verified past questions by subject and year in Practice Mode. Check your answers immediately with instant feedback and bookmark tricky questions for quick revision later.",
  },
  {
    step: "02",
    title: "Realistic CBT Mock Simulator",
    description:
      "Choose your academic field (Science, Arts, or Commercial) and up to 4 subjects (Use of English is compulsory). Practise under a real 2-hour countdown timer with a built-in calculator, question navigator, and keyboard shortcuts (A–D, N, P).",
  },
  {
    step: "03",
    title: "Weekly Ranked Exams & Leaderboards",
    description:
      "Compete in scheduled Morning or Evening ranked sittings with fair, server-enforced timers. Track your performance on both the Official Leaderboard (first attempt) and Personal Best Leaderboard across Weekly and All-Time rankings.",
  },
  {
    step: "04",
    title: "Step-by-Step AI Explanations",
    description:
      "After submitting a mock exam — or once a ranked examination closes — review every question with your selected option, the verified correct answer, and on-demand AI explanations. Explanations stay locked during live exams to protect fairness.",
  },
  {
    step: "05",
    title: "Progress Tracking & Privacy Controls",
    description:
      "Every completed test is saved in My Results with a per-subject score breakdown out of 400. You can resume in-progress exams without losing answers, and opt out of public leaderboards anytime in Settings.",
  },
];

const EXAM_BOARDS = [
  {
    code: "JAMB / UTME",
    status: "Available Now",
    live: true,
    description:
      "Past questions by year, full 4-subject UTME CBT simulator, and weekly ranked examinations.",
  },
  {
    code: "WAEC / GCE",
    status: "Coming Soon",
    live: false,
    description:
      "SSCE & GCE past questions, subject drills, and timed objective CBT simulations.",
  },
  {
    code: "NECO / GCE",
    status: "Coming Soon",
    live: false,
    description:
      "NECO SSCE & GCE past question bank and realistic computer-based mock practice.",
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-[#f5f6f8] text-gray-900">
      {/* Top Header */}
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-xs border-b border-gray-200/80 px-4 sm:px-8 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <ScrimmLogoMark size="md" />
            <span className="text-xl font-extrabold tracking-tight text-gray-900 leading-none">
              scrimm
              <sub className="text-[#2563eb] text-xs font-extrabold ml-0.5">
                edu
              </sub>
            </span>
          </Link>

          <Link
            href="/"
            className="px-4 py-2 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-800 transition-colors"
          >
            ← Back to Dashboard
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-8">
        {/* Hero / About Scrimm */}
        <section
          className="rounded-3xl border border-[#bfdbfe]/80 p-6 sm:p-10 shadow-xs space-y-4"
          style={{
            background:
              "linear-gradient(115deg, #f0f7ff 0%, #dbeafe 58%, #bfdbfe 100%)",
          }}
        >
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/90 border border-[#bfdbfe] text-[#1d4ed8] text-xs font-bold">
            About Scrimm
          </span>

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-gray-900">
            Making learning fun through competitive activity tracking.
          </h1>

          <p className="text-sm sm:text-base text-gray-700 leading-relaxed max-w-2xl">
            <strong>Scrimm</strong> is a platform developed to make learning fun
            by introducing competitive tracking of learners&apos; activity across
            fields like programming, general examinations, and more.
          </p>

          <div className="rounded-2xl bg-white/90 border border-[#bfdbfe]/80 p-4 sm:p-5 max-w-2xl">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#2563eb]">
              What is Scrimm Educational?
            </div>
            <p className="text-xs sm:text-sm text-gray-700 mt-1.5 leading-relaxed">
              This app is <strong>Scrimm Educational</strong> — Scrimm&apos;s
              dedicated sub-app for educational Computer-Based Tests (CBT)
              through realistic exam simulation. Practise real past questions,
              take timed mocks, climb official leaderboards, and review mistakes
              with AI explanations.
            </p>
          </div>
        </section>

        {/* Supported Examinations */}
        <section className="space-y-4">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-gray-900">
              Examination Categories
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Start preparing with JAMB UTME today — WAEC and NECO CBT banks are
              on the way.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {EXAM_BOARDS.map((board) => (
              <div
                key={board.code}
                className={`rounded-2xl border p-5 space-y-2.5 ${
                  board.live
                    ? "bg-white border-[#93c5fd] shadow-xs"
                    : "bg-white/70 border-gray-200/80"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-gray-900">
                    {board.code}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      board.live
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-gray-100 text-gray-600 border border-gray-200"
                    }`}
                  >
                    {board.status}
                  </span>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  {board.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* How to Use Scrimm Educational */}
        <section className="space-y-4">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-gray-900">
              How to Use Scrimm Educational
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Everything you need to go from daily practice to exam-day
              confidence.
            </p>
          </div>

          <div className="space-y-3">
            {FEATURES.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl bg-white border border-gray-200/80 p-5 shadow-2xs flex items-start gap-4"
              >
                <div className="w-10 h-10 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-[#1d4ed8] text-xs font-extrabold flex items-center justify-center shrink-0">
                  {item.step}
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-bold text-gray-900">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="rounded-2xl bg-white border border-gray-200/80 p-6 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
          <div>
            <h2 className="text-base font-extrabold text-gray-900">
              Ready to jump in?
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Head back to your dashboard to browse past questions or start a
              timed JAMB mock.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              href="/auth"
              className="px-4 py-2.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-sm font-semibold text-gray-800 transition-colors"
            >
              Sign In / Sign Up
            </Link>
            <Link
              href="/"
              className="px-5 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors"
            >
              Open Dashboard →
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
