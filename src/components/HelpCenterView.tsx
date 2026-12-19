"use client";

import Link from "next/link";
import React, { useState } from "react";
import type { PublicUser } from "@/lib/user-store";
import type { SupportReportCategory } from "@/models/SupportReport";

interface HelpCenterViewProps {
  user: PublicUser | null;
  onBackHome: () => void;
}

const CATEGORY_OPTIONS: Array<{ value: SupportReportCategory; label: string }> = [
  { value: "exam_issue", label: "Exam / Timer Issue" },
  { value: "question_error", label: "Wrong Question or Answer" },
  { value: "account_login", label: "Account & Login" },
  { value: "competition_leaderboard", label: "Live Competition / Leaderboard" },
  { value: "other", label: "General Query / Other" },
];

const FAQ_ITEMS: Array<{ q: string; a: string }> = [
  {
    q: "What is the difference between Submit Exam and End Exam?",
    a: "In a Mock Exam, clicking Submit Exam grades and saves your score with full AI explanations, while clicking End Exam cancels the session so it does not count. In a Live Ranked Competition, ending the exam immediately submits your answers and counts toward the leaderboard.",
  },
  {
    q: "How do Live Ranked Competitions work?",
    a: "Choose either the Morning or Evening sitting while the competition window is open. One official attempt is consumed as soon as you start, the timer runs on the server, and scores feed both the Overall (/400) and Subject-based leaderboards. Standings remain Provisional until finalized by admins.",
  },
  {
    q: "What happens if my network drops or I refresh mid-exam?",
    a: "Your answers autosave to the server and locally in your browser. If you reconnect or reload before your deadline, you can resume right where you stopped with your saved answers intact.",
  },
  {
    q: "How do AI Explanations and Topics to Revise work?",
    a: "After you submit a mock exam (or after a ranked window closes), open View Results to see your weakest topics with tailored AI Mini-Lessons, or click Review Answers to inspect step-by-step explanations for every question.",
  },
  {
    q: "What keyboard shortcuts can I use during CBT exams?",
    a: "Press A, B, C, or D to pick an option, N to move to the next question, and P to go back to the previous question. You can also open the built-in Calculator from the top bar anytime.",
  },
  {
    q: "How is my privacy protected on the Leaderboard?",
    a: "Only your public display name appears on leaderboards — never your email address or full legal name. You can also opt out of public leaderboards anytime from Settings.",
  },
];

export function HelpCenterView({ user, onBackHome }: HelpCenterViewProps) {
  const [name, setName] = useState(user?.fullName || user?.displayName || "");
  const [email, setEmail] = useState(user?.email || "");
  const [category, setCategory] = useState<SupportReportCategory>("exam_issue");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: user ? user.fullName || user.displayName : name,
          email: user ? user.email : email,
          category,
          subject,
          message,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setError(data.error || "Could not submit your query. Please try again.");
        return;
      }
      setSuccess(
        data.message ||
          "Your query has been sent to our admin team. We will review it shortly."
      );
      setSubject("");
      setMessage("");
    } catch {
      setError("Network error while sending your query. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-6 animate-fade-up">
      {/* Query / Complaint Form */}
      <div className="bg-white border border-gray-200/80 rounded-3xl p-6 sm:p-8 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#eff6ff] border border-[#bfdbfe] text-[#1d4ed8] text-xs font-bold">
              Help &amp; Support
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900 tracking-tight">
              Send a Query or Report an Issue
            </h1>
            <p className="text-xs sm:text-sm text-gray-500">
              Spotted a wrong answer, timer bug, or account issue? Send it directly to our admin team.
            </p>
          </div>

          <button
            type="button"
            onClick={onBackHome}
            className="px-4 py-2 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 cursor-pointer transition-colors"
          >
            ← Back to Home
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {user ? (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200/80 text-xs text-gray-600">
              <span>Submitting as</span>
              <strong className="text-gray-900">
                {user.fullName || user.displayName}
              </strong>
              <span className="text-gray-400">({user.email})</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="help-name"
                  className="block text-xs font-bold text-gray-700"
                >
                  Your Name
                </label>
                <input
                  id="help-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Chinedu Okafor"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="help-email"
                  className="block text-xs font-bold text-gray-700"
                >
                  Email Address
                </label>
                <input
                  id="help-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="help-category"
                className="block text-xs font-bold text-gray-700"
              >
                Category
              </label>
              <select
                id="help-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as SupportReportCategory)
                }
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15 cursor-pointer"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="help-subject"
                className="block text-xs font-bold text-gray-700"
              >
                Subject
              </label>
              <input
                id="help-subject"
                type="text"
                required
                minLength={4}
                maxLength={140}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of your query or complaint"
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="help-message"
              className="block text-xs font-bold text-gray-700"
            >
              Details
            </label>
            <textarea
              id="help-message"
              required
              minLength={10}
              maxLength={2000}
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Include subject/year/question number or what happened so our admin team can fix it quickly..."
              className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15 resize-y"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {success && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              {success}
            </div>
          )}

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
            >
              {submitting ? "Sending..." : "Send to Admin"}
            </button>
          </div>
        </form>
      </div>

      {/* FAQ Accordion */}
      <div className="bg-white border border-gray-200/80 rounded-3xl p-6 sm:p-8 shadow-2xs space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900 tracking-tight">
            Frequently Asked Questions
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Quick answers to common questions about Scrimm Educational.
          </p>
        </div>

        <div className="divide-y divide-gray-100 border border-gray-200/80 rounded-2xl overflow-hidden">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="bg-white">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-gray-50/80 transition-colors cursor-pointer"
                >
                  <span className="text-xs sm:text-sm font-bold text-gray-900">
                    {item.q}
                  </span>
                  <span
                    className={`w-6 h-6 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center text-sm font-bold shrink-0 transition-transform duration-200 ${
                      isOpen ? "rotate-45 bg-[#eff6ff] text-[#1d4ed8]" : ""
                    }`}
                    aria-hidden="true"
                  >
                    +
                  </span>
                </button>
                {isOpen && (
                  <div className="px-4 sm:px-5 pb-4 text-xs sm:text-sm text-gray-600 leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-2.5 text-xs font-semibold">
          <Link
            href="/about"
            className="px-3.5 py-2 rounded-full bg-[#eff6ff] hover:bg-[#dbeafe] text-[#1d4ed8] transition-colors"
          >
            About Scrimm Educational
          </Link>
          <Link
            href="/privacy"
            className="px-3.5 py-2 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors"
          >
            Privacy Policy
          </Link>
          <Link
            href="/terms"
            className="px-3.5 py-2 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors"
          >
            Terms of Service
          </Link>
        </div>
      </div>
    </section>
  );
}
