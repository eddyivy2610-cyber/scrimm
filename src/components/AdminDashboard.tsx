"use client";

import Link from "next/link";
import React, { useEffect, useState } from "react";
import type { AdminQuestionItem } from "@/lib/admin-questions";
import type { StoredQuestionFlag } from "@/lib/ai-explain";
import type { StoredAuditLog, StoredExamAttempt, StoredExamWindow, StoredRankedExam } from "@/lib/exam-store";
import { formatDurationCompact } from "@/lib/leaderboard-shared";
import type { PublicUser } from "@/lib/user-store";
import type { OptionKey } from "@/models/Question";
import type { ExamCategory, RankedExamStatus } from "@/models/RankedExam";

const OPTION_KEYS: readonly OptionKey[] = ["A", "B", "C", "D"];

type AdminTab = "overview" | "ranked" | "questions" | "flags" | "attempts" | "audit";

interface AdminRankedExamRow extends StoredRankedExam {
  windows: StoredExamWindow[];
  stats: {
    total: number;
    inProgress: number;
    submitted: number;
    autoSubmitted: number;
    invalidated: number;
  };
}

interface AdminAttemptRow extends StoredExamAttempt {
  userDisplayName: string;
  userEmail: string | null;
}

const ALL_SUBJECTS = ["English", "Mathematics", "Physics", "Chemistry", "Biology"];

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function AdminDashboard({ admin }: { admin: PublicUser }) {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Data slices
  const [rankedExams, setRankedExams] = useState<AdminRankedExamRow[]>([]);
  const [questions, setQuestions] = useState<AdminQuestionItem[]>([]);
  const [questionsTotal, setQuestionsTotal] = useState(0);
  const [flags, setFlags] = useState<StoredQuestionFlag[]>([]);
  const [attempts, setAttempts] = useState<AdminAttemptRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<StoredAuditLog[]>([]);
  const [reloadTick, setReloadTick] = useState(0);

  // Question filters & edit modal
  const [qSubject, setQSubject] = useState("all");
  const [qStatus, setQStatus] = useState<"all" | "active" | "disabled" | "flagged">("all");
  const [qSearch, setQSearch] = useState("");
  const [editingQuestion, setEditingQuestion] = useState<AdminQuestionItem | null>(null);
  const [importing, setImporting] = useState(false);

  // Create Ranked Exam form
  const [examTitle, setExamTitle] = useState("");
  const [examCategory, setExamCategory] = useState<ExamCategory>("full_mock");
  const [examSubject, setExamSubject] = useState("Mathematics");
  const [examDuration, setExamDuration] = useState(120);
  const [examQuestionCount, setExamQuestionCount] = useState(40);
  const [examStatus, setExamStatus] = useState<RankedExamStatus>("scheduled");
  const [morningOpen, setMorningOpen] = useState(() => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    return toLocalInputValue(d);
  });
  const [morningLatest, setMorningLatest] = useState(() => {
    const d = new Date(Date.now() + 3 * 60 * 60 * 1000);
    return toLocalInputValue(d);
  });
  const [morningClose, setMorningClose] = useState(() => {
    const d = new Date(Date.now() + 4 * 60 * 60 * 1000);
    return toLocalInputValue(d);
  });
  const [includeEvening, setIncludeEvening] = useState(true);
  const [eveningOpen, setEveningOpen] = useState(() => {
    const d = new Date(Date.now() + 8 * 60 * 60 * 1000);
    return toLocalInputValue(d);
  });
  const [eveningLatest, setEveningLatest] = useState(() => {
    const d = new Date(Date.now() + 9 * 60 * 60 * 1000);
    return toLocalInputValue(d);
  });
  const [eveningClose, setEveningClose] = useState(() => {
    const d = new Date(Date.now() + 10 * 60 * 60 * 1000);
    return toLocalInputValue(d);
  });
  const [creatingExam, setCreatingExam] = useState(false);

  // Attempt invalidation modal
  const [invalidatingAttempt, setInvalidatingAttempt] =
    useState<AdminAttemptRow | null>(null);
  const [invalidationReason, setInvalidationReason] = useState("");

  useEffect(() => {
    let cancelled = false;
    const loadAll = async () => {
      try {
        const qParams = new URLSearchParams({
          subject: qSubject,
          status: qStatus,
          search: qSearch,
          limit: "60",
        });

        const [rExams, rQuestions, rFlags, rAttempts, rLogs] = await Promise.all([
          fetch("/api/admin/ranked-exams", { cache: "no-store" }),
          fetch(`/api/admin/questions?${qParams.toString()}`, { cache: "no-store" }),
          fetch("/api/admin/flags", { cache: "no-store" }),
          fetch("/api/admin/attempts", { cache: "no-store" }),
          fetch("/api/admin/audit-logs", { cache: "no-store" }),
        ]);

        if (cancelled) return;
        if (rExams.ok) {
          const j = (await rExams.json()) as { exams: AdminRankedExamRow[] };
          setRankedExams(j.exams ?? []);
        }
        if (rQuestions.ok) {
          const j = (await rQuestions.json()) as {
            questions: AdminQuestionItem[];
            total: number;
          };
          setQuestions(j.questions ?? []);
          setQuestionsTotal(j.total ?? 0);
        }
        if (rFlags.ok) {
          const j = (await rFlags.json()) as { flags: StoredQuestionFlag[] };
          setFlags(j.flags ?? []);
        }
        if (rAttempts.ok) {
          const j = (await rAttempts.json()) as { attempts: AdminAttemptRow[] };
          setAttempts(j.attempts ?? []);
        }
        if (rLogs.ok) {
          const j = (await rLogs.json()) as { logs: StoredAuditLog[] };
          setAuditLogs(j.logs ?? []);
        }
      } catch {
        if (!cancelled) setError("Failed to refresh admin data.");
      }
    };
    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [reloadTick, qSubject, qStatus, qSearch]);

  const refresh = () => setReloadTick((n) => n + 1);

  const handleCreateRankedExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!examTitle.trim()) {
      setError("Please enter an examination title.");
      return;
    }

    const windows: Array<{
      sitting: "morning" | "evening";
      opensAt: string;
      latestStartAt: string;
      closesAt: string;
    }> = [
      {
        sitting: "morning",
        opensAt: new Date(morningOpen).toISOString(),
        latestStartAt: new Date(morningLatest).toISOString(),
        closesAt: new Date(morningClose).toISOString(),
      },
    ];
    if (includeEvening) {
      windows.push({
        sitting: "evening" as const,
        opensAt: new Date(eveningOpen).toISOString(),
        latestStartAt: new Date(eveningLatest).toISOString(),
        closesAt: new Date(eveningClose).toISOString(),
      });
    }

    setCreatingExam(true);
    try {
      const res = await fetch("/api/admin/ranked-exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: examTitle.trim(),
          category: examCategory,
          subject: examCategory === "subject" ? examSubject : null,
          subjects:
            examCategory === "subject"
              ? [examSubject]
              : ["English", "Mathematics", "Physics", "Chemistry"],
          durationMinutes: examDuration,
          questionCount: examQuestionCount,
          status: examStatus,
          windows,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Unable to create ranked exam.");
        return;
      }
      setExamTitle("");
      setNotice("Ranked examination created and scheduled.");
      refresh();
    } finally {
      setCreatingExam(false);
    }
  };

  const handleUpdateExamStatus = async (
    examId: string,
    status: RankedExamStatus
  ) => {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/admin/ranked-exams/${examId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error ?? "Unable to update status.");
      return;
    }
    setNotice(`Examination status updated to "${status}".`);
    refresh();
  };

  const handleToggleQuestionActive = async (q: AdminQuestionItem) => {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/admin/questions/${q.sourceHash}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        isActive: !q.isActive,
        reason: q.isActive ? "Disabled by admin" : "Re-enabled by admin",
      }),
    });
    if (!res.ok) {
      setError("Unable to toggle question status.");
      return;
    }
    setNotice(q.isActive ? "Question disabled." : "Question re-enabled.");
    refresh();
  };

  const handleSaveQuestionEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuestion) return;
    setError(null);
    setNotice(null);
    const res = await fetch(
      `/api/admin/questions/${editingQuestion.sourceHash}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: editingQuestion.prompt,
          instruction: editingQuestion.instruction,
          topic: editingQuestion.topic,
          options: editingQuestion.options,
          correctOption: editingQuestion.correctOption,
          explanation: editingQuestion.explanation,
          isActive: editingQuestion.isActive,
          reason: "Edited in Scrimm Admin",
        }),
      }
    );
    if (!res.ok) {
      setError("Failed to save question changes.");
      return;
    }
    setEditingQuestion(null);
    setNotice("Question updated and logged in Audit Log.");
    refresh();
  };

  const handleTriggerImport = async () => {
    setImporting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/questions", { method: "POST" });
      const json = (await res.json()) as {
        mode?: string;
        summary?: { validQuestions: number; issuesCount: number };
        result?: { inserted: number; updated: number; skipped: number };
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? "Import failed.");
        return;
      }
      if (json.mode === "mongodb" && json.result) {
        setNotice(
          `Import complete: ${json.result.inserted} inserted, ${json.result.updated} updated, ${json.result.skipped} skipped.`
        );
      } else if (json.summary) {
        setNotice(
          `Local /data verified: ${json.summary.validQuestions} valid questions, ${json.summary.issuesCount} issues (connect MONGODB_URI to persist).`
        );
      }
      refresh();
    } finally {
      setImporting(false);
    }
  };

  const handleResolveFlag = async (
    flag: StoredQuestionFlag,
    status: "resolved" | "dismissed",
    applyAiOption: boolean
  ) => {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/flags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        flagId: flag.id,
        status,
        applyOption: applyAiOption ? flag.aiSuggestedOption : null,
        resolutionNote: applyAiOption
          ? `Adopted AI option ${flag.aiSuggestedOption}`
          : status === "dismissed"
            ? "Kept stored answer key"
            : "Reviewed and resolved",
      }),
    });
    if (!res.ok) {
      setError("Failed to update flag.");
      return;
    }
    setNotice(`Flag marked as ${status}.`);
    refresh();
  };

  const handleInvalidateAttempt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invalidatingAttempt) return;
    if (!invalidationReason.trim()) {
      setError("A mandatory reason is required to invalidate an attempt.");
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(
      `/api/admin/attempts/${invalidatingAttempt.id}/invalidate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: invalidationReason.trim() }),
      }
    );
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error ?? "Failed to invalidate attempt.");
      return;
    }
    setInvalidatingAttempt(null);
    setInvalidationReason("");
    setNotice("Attempt invalidated and excluded from public rankings.");
    refresh();
  };

  const openFlagsCount = flags.filter((f) => f.status === "open").length;

  const navItems: Array<{ id: AdminTab; label: string; badge?: number }> = [
    { id: "overview", label: "Overview" },
    { id: "ranked", label: "Ranked Exams", badge: rankedExams.length },
    { id: "questions", label: "Questions", badge: questionsTotal },
    { id: "flags", label: "AI Flags", badge: openFlagsCount },
    { id: "attempts", label: "Attempts", badge: attempts.length },
    { id: "audit", label: "Audit Log", badge: auditLogs.length },
  ];

  return (
    <div className="min-h-dvh bg-[#f7f8fa] text-gray-900 flex flex-col lg:flex-row">
      {/* Left Sidebar */}
      <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-gray-200/80 p-4 flex flex-col justify-between gap-4 shrink-0">
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <Link href="/admin" className="inline-flex items-baseline gap-0.5">
              <span className="text-xl font-extrabold tracking-tight text-gray-900">
                scrimm
              </span>
              <sub className="text-xs font-extrabold text-[#2563eb] ml-0.5">
                admin
              </sub>
            </Link>
            <Link
              href="/"
              className="text-xs font-semibold text-[#2563eb] hover:underline"
            >
              Student App →
            </Link>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "bg-[#eff6ff] text-[#1d4ed8]"
                      : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        item.id === "flags" && openFlagsCount > 0
                          ? "bg-amber-100 text-amber-800"
                          : active
                            ? "bg-[#dbeafe] text-[#1d4ed8]"
                            : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block rounded-xl bg-[#f8fbff] border border-[#dbeafe] p-3 text-xs space-y-0.5">
          <div className="font-bold text-gray-900 truncate">{admin.fullName}</div>
          <div className="text-[11px] text-gray-500 truncate">{admin.email}</div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900">
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
            <p className="text-xs sm:text-sm text-gray-500">
              Scrimm Edu control plane — ranked exams, question bank, AI flags &amp; audit trail.
            </p>
          </div>
          <button
            type="button"
            onClick={refresh}
            className="px-4 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 cursor-pointer"
          >
            Refresh Data
          </button>
        </header>

        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-800 font-medium">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-700 font-medium">
            {error}
          </div>
        )}

        {/* OVERVIEW TAB */}
        {tab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: "Questions", value: questionsTotal, action: () => setTab("questions") },
                { label: "Ranked Exams", value: rankedExams.length, action: () => setTab("ranked") },
                { label: "Open AI Flags", value: openFlagsCount, action: () => setTab("flags") },
                { label: "Recorded Attempts", value: attempts.length, action: () => setTab("attempts") },
              ].map((card) => (
                <button
                  key={card.label}
                  type="button"
                  onClick={card.action}
                  className="text-left bg-white border border-gray-200/80 hover:border-[#2563eb] rounded-2xl p-5 shadow-2xs transition-colors cursor-pointer"
                >
                  <div className="text-xs font-semibold text-gray-500">
                    {card.label}
                  </div>
                  <div className="text-2xl font-extrabold text-gray-900 mt-1">
                    {card.value}
                  </div>
                </button>
              ))}
            </div>

            <div className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-extrabold text-gray-900">
                Recent Audit Events
              </h2>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-gray-500">
                  No administrative actions recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-gray-100">
                  {auditLogs.slice(0, 8).map((log) => (
                    <div
                      key={log.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-[#1d4ed8]">
                          {log.action}
                        </span>{" "}
                        <span className="text-gray-700">— {log.reason}</span>
                      </div>
                      <span className="text-gray-400">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* RANKED EXAMS TAB */}
        {tab === "ranked" && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateRankedExam}
              className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-4 shadow-2xs"
            >
              <h2 className="text-sm font-extrabold text-gray-900">
                Create Ranked Examination (Morning &amp; Evening Sittings)
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-gray-700">Title</span>
                  <input
                    type="text"
                    required
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="e.g. Week 1 Full UTME Mock"
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-gray-700">Category</span>
                  <select
                    value={examCategory}
                    onChange={(e) => setExamCategory(e.target.value as ExamCategory)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  >
                    <option value="full_mock">Full Mock (400 marks)</option>
                    <option value="subject">Subject Exam (%)</option>
                  </select>
                </label>

                {examCategory === "subject" && (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-gray-700">Subject</span>
                    <select
                      value={examSubject}
                      onChange={(e) => setExamSubject(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
                    >
                      {ALL_SUBJECTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-gray-700">
                    Duration (minutes)
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={examDuration}
                    onChange={(e) => setExamDuration(Number(e.target.value))}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-gray-700">
                    Questions to Pick
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={examQuestionCount}
                    onChange={(e) => setExamQuestionCount(Number(e.target.value))}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-gray-700">
                    Initial Status
                  </span>
                  <select
                    value={examStatus}
                    onChange={(e) =>
                      setExamStatus(e.target.value as RankedExamStatus)
                    }
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  >
                    <option value="scheduled">Scheduled (Countdown Active)</option>
                    <option value="open">Open Immediately</option>
                    <option value="draft">Draft</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-gray-100">
                <div className="rounded-xl bg-[#f8fbff] border border-[#dbeafe] p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-[#1d4ed8]">
                    Morning Sitting
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="text-[11px] text-gray-600 space-y-1">
                      <span>Opens</span>
                      <input
                        type="datetime-local"
                        value={morningOpen}
                        onChange={(e) => setMorningOpen(e.target.value)}
                        className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px]"
                      />
                    </label>
                    <label className="text-[11px] text-gray-600 space-y-1">
                      <span>Latest Start</span>
                      <input
                        type="datetime-local"
                        value={morningLatest}
                        onChange={(e) => setMorningLatest(e.target.value)}
                        className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px]"
                      />
                    </label>
                    <label className="text-[11px] text-gray-600 space-y-1">
                      <span>Closes</span>
                      <input
                        type="datetime-local"
                        value={morningClose}
                        onChange={(e) => setMorningClose(e.target.value)}
                        className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px]"
                      />
                    </label>
                  </div>
                </div>

                <div className="rounded-xl bg-[#f8fbff] border border-[#dbeafe] p-3.5 space-y-2.5">
                  <label className="flex items-center justify-between text-xs font-bold text-[#1d4ed8]">
                    <span>Evening Sitting</span>
                    <input
                      type="checkbox"
                      checked={includeEvening}
                      onChange={(e) => setIncludeEvening(e.target.checked)}
                    />
                  </label>
                  {includeEvening && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <label className="text-[11px] text-gray-600 space-y-1">
                        <span>Opens</span>
                        <input
                          type="datetime-local"
                          value={eveningOpen}
                          onChange={(e) => setEveningOpen(e.target.value)}
                          className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px]"
                        />
                      </label>
                      <label className="text-[11px] text-gray-600 space-y-1">
                        <span>Latest Start</span>
                        <input
                          type="datetime-local"
                          value={eveningLatest}
                          onChange={(e) => setEveningLatest(e.target.value)}
                          className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px]"
                        />
                      </label>
                      <label className="text-[11px] text-gray-600 space-y-1">
                        <span>Closes</span>
                        <input
                          type="datetime-local"
                          value={eveningClose}
                          onChange={(e) => setEveningClose(e.target.value)}
                          className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px]"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={creatingExam}
                className="px-5 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {creatingExam ? "Creating..." : "Create Ranked Examination"}
              </button>
            </form>

            {/* Existing Ranked Exams List */}
            <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-5 py-3.5 border-b border-gray-100 font-extrabold text-sm text-gray-900">
                Scheduled &amp; Past Ranked Examinations ({rankedExams.length})
              </div>
              {rankedExams.length === 0 ? (
                <div className="p-6 text-xs text-gray-500">
                  No ranked examinations created yet. Create one above to activate the live countdown on Home and Leaderboard.
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {rankedExams.map((exam) => (
                    <div
                      key={exam.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-gray-900">
                            {exam.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#1d4ed8] text-[10px] font-bold uppercase">
                            {exam.status}
                          </span>
                          <span className="text-[11px] text-gray-500">
                            {exam.category === "full_mock"
                              ? "Full Mock (400)"
                              : `Subject: ${exam.subject ?? exam.subjects[0]}`}
                            {" • "}
                            {exam.totalQuestions} Qs • {exam.durationMinutes}m
                          </span>
                        </div>
                        <div className="text-[11px] text-gray-500">
                          Attempts: {exam.stats.total} total ({exam.stats.submitted} submitted,{" "}
                          {exam.stats.inProgress} in progress, {exam.stats.invalidated} invalidated)
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(["scheduled", "open", "closed", "published", "cancelled"] as RankedExamStatus[]).map(
                          (st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={exam.status === st}
                              onClick={() => void handleUpdateExamStatus(exam.id, st)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                                exam.status === st
                                  ? "bg-[#2563eb] text-white cursor-default"
                                  : "border border-gray-200 bg-white hover:bg-gray-50 text-gray-700"
                              }`}
                            >
                              {st}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* QUESTIONS TAB */}
        {tab === "questions" && (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={qSubject}
                  onChange={(e) => setQSubject(e.target.value)}
                  className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs"
                >
                  <option value="all">All Subjects</option>
                  {ALL_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  value={qStatus}
                  onChange={(e) =>
                    setQStatus(
                      e.target.value as "all" | "active" | "disabled" | "flagged"
                    )
                  }
                  className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs"
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="disabled">Disabled</option>
                  <option value="flagged">AI Flagged</option>
                </select>
                <input
                  type="search"
                  value={qSearch}
                  onChange={(e) => setQSearch(e.target.value)}
                  placeholder="Search question text..."
                  className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs w-56"
                />
              </div>

              <button
                type="button"
                disabled={importing}
                onClick={() => void handleTriggerImport()}
                className="px-4 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {importing ? "Running Import..." : "Import / Verify /data Bank"}
              </button>
            </div>

            <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
              {questions.map((q) => (
                <div
                  key={q.sourceHash}
                  className="p-4 flex flex-wrap items-start justify-between gap-4"
                >
                  <div className="space-y-1 flex-1 min-w-[240px]">
                    <div className="flex items-center gap-2 flex-wrap text-[11px]">
                      <span className="font-bold text-[#1d4ed8]">
                        {q.subject} {q.year}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-semibold">
                        Key: {q.correctOption}
                      </span>
                      {!q.isActive && (
                        <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
                          Disabled
                        </span>
                      )}
                      {q.aiFlagged && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                          AI Flagged
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-gray-800 line-clamp-2">
                      {q.prompt}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingQuestion(q)}
                      className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleQuestionActive(q)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        q.isActive
                          ? "bg-red-50 text-red-700 hover:bg-red-100"
                          : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      }`}
                    >
                      {q.isActive ? "Disable" : "Enable"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* AI FLAGS TAB */}
        {tab === "flags" && (
          <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
            {flags.length === 0 ? (
              <div className="p-6 text-xs text-gray-500">
                No AI disagreement flags recorded. When the AI explanation disagrees with a stored answer key, it automatically appears here for admin review.
              </div>
            ) : (
              flags.map((flag) => (
                <div key={flag.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="font-bold text-gray-900">
                        {flag.subject} {flag.year}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-semibold">
                        Stored: {flag.storedOption}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                        AI Suggested: {flag.aiSuggestedOption}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#1d4ed8] text-[10px] font-bold uppercase">
                        {flag.status}
                      </span>
                    </div>
                    <span className="text-[11px] text-gray-400">
                      Model: {flag.aiModel}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 bg-gray-50 rounded-xl p-3">
                    {flag.aiExcerpt}
                  </p>
                  {flag.status === "open" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleResolveFlag(flag, "resolved", true)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold cursor-pointer"
                      >
                        Accept AI Answer ({flag.aiSuggestedOption})
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveFlag(flag, "dismissed", false)}
                        className="px-3.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 cursor-pointer"
                      >
                        Keep Stored Key ({flag.storedOption}) &amp; Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* ATTEMPTS & MODERATION TAB */}
        {tab === "attempts" && (
          <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs">
            {attempts.length === 0 ? (
              <div className="p-6 text-xs text-gray-500">
                No examination attempts recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-100 text-gray-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Candidate</th>
                      <th className="px-4 py-3 font-semibold">Mode</th>
                      <th className="px-4 py-3 font-semibold">Score</th>
                      <th className="px-4 py-3 font-semibold">Time</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {attempts.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-3">
                          <div className="font-bold text-gray-900">
                            {a.userDisplayName}
                          </div>
                          {a.userEmail && (
                            <div className="text-[11px] text-gray-400">
                              {a.userEmail}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 capitalize">
                          {a.mode}
                          {a.sitting ? ` (${a.sitting})` : ""}
                        </td>
                        <td className="px-4 py-3 font-bold">
                          {a.category === "full_mock"
                            ? `${a.score}/${a.maxScore}`
                            : `${a.percentage}%`}
                        </td>
                        <td className="px-4 py-3">
                          {formatDurationCompact(a.timeTakenSeconds)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              a.status === "invalidated"
                                ? "bg-red-100 text-red-700"
                                : a.status === "in_progress"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {a.status}
                          </span>
                          {a.invalidation && (
                            <div className="text-[10px] text-red-600 mt-0.5">
                              {a.invalidation.reason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {a.status !== "invalidated" && (
                            <button
                              type="button"
                              onClick={() => {
                                setInvalidatingAttempt(a);
                                setInvalidationReason("");
                              }}
                              className="px-3 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold cursor-pointer"
                            >
                              Invalidate
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* AUDIT LOG TAB */}
        {tab === "audit" && (
          <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
            {auditLogs.length === 0 ? (
              <div className="p-6 text-xs text-gray-500">
                No audit log entries yet.
              </div>
            ) : (
              auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-4 flex flex-wrap items-start justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-[#1d4ed8]">
                      {log.action}{" "}
                      <span className="text-gray-500 font-normal">
                        ({log.targetType}: {log.targetId})
                      </span>
                    </div>
                    <div className="text-gray-700">{log.reason}</div>
                  </div>
                  <div className="text-[11px] text-gray-400">
                    {new Date(log.createdAt).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* Edit Question Modal */}
      {editingQuestion && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveQuestionEdit}
            className="bg-white rounded-2xl max-w-xl w-full p-5 space-y-3 max-h-[90dvh] overflow-y-auto shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-900">
                Edit Question ({editingQuestion.subject} {editingQuestion.year})
              </h3>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="text-xs text-gray-500 hover:text-gray-900 cursor-pointer"
              >
                Close
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-gray-700">Prompt</span>
              <textarea
                rows={3}
                value={editingQuestion.prompt}
                onChange={(e) =>
                  setEditingQuestion({
                    ...editingQuestion,
                    prompt: e.target.value,
                  })
                }
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {OPTION_KEYS.map((k) => (
                <label key={k} className="block space-y-1">
                  <span className="text-xs font-semibold text-gray-700">
                    Option {k}
                  </span>
                  <input
                    type="text"
                    value={editingQuestion.options[k]}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        options: {
                          ...editingQuestion.options,
                          [k]: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs"
                  />
                </label>
              ))}
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-gray-700">
                Correct Option
              </span>
              <select
                value={editingQuestion.correctOption}
                onChange={(e) =>
                  setEditingQuestion({
                    ...editingQuestion,
                    correctOption: e.target.value as OptionKey,
                  })
                }
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
              >
                {OPTION_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-gray-700">
                Explanation
              </span>
              <textarea
                rows={2}
                value={editingQuestion.explanation}
                onChange={(e) =>
                  setEditingQuestion({
                    ...editingQuestion,
                    explanation: e.target.value,
                  })
                }
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Invalidate Attempt Modal */}
      {invalidatingAttempt && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleInvalidateAttempt}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl"
          >
            <h3 className="text-sm font-extrabold text-gray-900">
              Invalidate Attempt
            </h3>
            <p className="text-xs text-gray-600">
              Invalidating{" "}
              <span className="font-bold">
                {invalidatingAttempt.userDisplayName}
              </span>
              &apos;s attempt preserves the historical record, excludes it from
              all public leaderboards, and records this action in the Audit Log.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-gray-700">
                Mandatory Reason
              </span>
              <textarea
                required
                rows={3}
                value={invalidationReason}
                onChange={(e) => setInvalidationReason(e.target.value)}
                placeholder="State the reason for invalidation..."
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setInvalidatingAttempt(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                Confirm Invalidation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
