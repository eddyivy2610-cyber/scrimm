"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useMemo, useState } from "react";
import { LeaderboardView } from "@/components/LeaderboardView";
import { MathText } from "@/components/MathText";
import { QuestionImageCanvas } from "@/components/QuestionImageCanvas";
import {
  ADMIN_ROLES,
  ADMIN_ROLE_DESCRIPTIONS,
  ADMIN_ROLE_LABELS,
  hasAdminPermission,
  type AdminRole,
} from "@/lib/admin-permissions";
import type {
  PlatformConfig,
  StoredAnnouncement,
  StoredSubject,
} from "@/lib/admin-platform";
import type {
  AdminQuestionItem,
  QuestionDifficulty,
} from "@/lib/admin-questions";
import type { PublicAdmin } from "@/lib/admin-store";
import type { StoredQuestionFlag } from "@/lib/ai-explain";
import type {
  StoredAuditLog,
  StoredExamAttempt,
  StoredExamWindow,
  StoredRankedExam,
} from "@/lib/exam-store";
import { formatDurationCompact } from "@/lib/leaderboard-shared";
import type { PublicUser } from "@/lib/user-store";
import type { OptionKey } from "@/models/Question";
import type { ExamCategory, RankedExamStatus } from "@/models/RankedExam";

const OPTION_KEYS: readonly OptionKey[] = ["A", "B", "C", "D"];

type AdminModule =
  | "overview"
  | "subjects"
  | "questions"
  | "practice_exams"
  | "full_mock"
  | "ranked_exams"
  | "schedule"
  | "leaderboards"
  | "attempt_monitoring"
  | "students"
  | "administrators"
  | "user_reports"
  | "analytics"
  | "announcements"
  | "ai_config"
  | "settings"
  | "audit_logs";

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

interface AdminUserRow extends PublicUser {
  examStats: {
    total: number;
    ranked: number;
    bestScore: number | null;
  };
}

interface PlatformApiResponse {
  subjects: StoredSubject[];
  announcements: StoredAnnouncement[];
  config: PlatformConfig;
  aiStatus: {
    model: string;
    provider: string;
    configured: boolean;
  };
  metrics: {
    registeredStudents: number;
    activeSessions: number;
    completedAttempts: number;
    rankedAttempts: number;
    mockAttempts: number;
    avgPercentage: number;
  };
}

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatLagosDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function AdminDashboard({ admin }: { admin: PublicAdmin }) {
  const router = useRouter();
  const [activeModule, setActiveModule] = useState<AdminModule>("overview");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Platform & metrics state
  const [platform, setPlatform] = useState<PlatformApiResponse | null>(null);
  const [rankedExams, setRankedExams] = useState<AdminRankedExamRow[]>([]);
  const [questions, setQuestions] = useState<AdminQuestionItem[]>([]);
  const [questionsTotal, setQuestionsTotal] = useState(0);
  const [flags, setFlags] = useState<StoredQuestionFlag[]>([]);
  const [attempts, setAttempts] = useState<AdminAttemptRow[]>([]);
  const [students, setStudents] = useState<AdminUserRow[]>([]);
  const [adminsList, setAdminsList] = useState<AdminUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<StoredAuditLog[]>([]);

  // Filters
  const [qSubject, setQSubject] = useState("all");
  const [qStatus, setQStatus] = useState<"all" | "active" | "disabled" | "flagged">("all");
  const [qSearch, setQSearch] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [studentStatus, setStudentStatus] = useState<"all" | "active" | "suspended">("all");
  const [attemptFilter, setAttemptFilter] = useState<"all" | "in_progress" | "submitted" | "invalidated">("all");

  // Modals
  const [editingQuestion, setEditingQuestion] = useState<AdminQuestionItem | null>(null);
  const [previewQuestion, setPreviewQuestion] = useState<AdminQuestionItem | null>(null);
  const [creatingQuestionOpen, setCreatingQuestionOpen] = useState(false);
  const [newQuestion, setNewQuestion] = useState({
    subject: "English",
    year: new Date().getFullYear(),
    topic: "",
    difficulty: "medium" as QuestionDifficulty,
    instruction: "",
    prompt: "",
    imageUrl: "",
    options: { A: "", B: "", C: "", D: "" } as Record<OptionKey, string>,
    correctOption: "A" as OptionKey,
    explanation: "",
  });

  const [importing, setImporting] = useState(false);
  const [inspectingStudent, setInspectingStudent] = useState<AdminUserRow | null>(null);
  const [suspendingStudent, setSuspendingStudent] = useState<AdminUserRow | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [invalidatingAttempt, setInvalidatingAttempt] = useState<AdminAttemptRow | null>(null);
  const [invalidationReason, setInvalidationReason] = useState("");

  // Subject form
  const [newSubjName, setNewSubjName] = useState("");
  const [newSubjCode, setNewSubjCode] = useState("");
  const [newSubjField, setNewSubjField] = useState<StoredSubject["field"]>("science");
  const [newSubjDesc, setNewSubjDesc] = useState("");

  // Announcement form
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annAudience, setAnnAudience] = useState<StoredAnnouncement["audience"]>("all");

  // Create Ranked Exam form
  const [examTitle, setExamTitle] = useState("");
  const [examCategory, setExamCategory] = useState<ExamCategory>("full_mock");
  const [examSubject, setExamSubject] = useState("Mathematics");
  const [examDuration, setExamDuration] = useState(120);
  const [examQuestionCount, setExamQuestionCount] = useState(40);
  const [examStatus, setExamStatus] = useState<RankedExamStatus>("scheduled");
  const [morningOpen, setMorningOpen] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 2 * 60 * 60 * 1000))
  );
  const [morningLatest, setMorningLatest] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 3 * 60 * 60 * 1000))
  );
  const [morningClose, setMorningClose] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 4 * 60 * 60 * 1000))
  );
  const [includeEvening, setIncludeEvening] = useState(true);
  const [eveningOpen, setEveningOpen] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 8 * 60 * 60 * 1000))
  );
  const [eveningLatest, setEveningLatest] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 9 * 60 * 60 * 1000))
  );
  const [eveningClose, setEveningClose] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 10 * 60 * 60 * 1000))
  );
  const [creatingExam, setCreatingExam] = useState(false);

  const can = (perm: Parameters<typeof hasAdminPermission>[1]) =>
    hasAdminPermission(admin.adminRole, perm);

  // Live clock for active session remaining time
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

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
        const sParams = new URLSearchParams({
          role: "candidate",
          status: studentStatus,
          search: studentSearch,
        });

        const [
          rPlatform,
          rExams,
          rQuestions,
          rFlags,
          rAttempts,
          rStudents,
          rAdmins,
          rLogs,
        ] = await Promise.all([
          fetch("/api/admin/platform", { cache: "no-store" }),
          fetch("/api/admin/ranked-exams", { cache: "no-store" }),
          fetch(`/api/admin/questions?${qParams.toString()}`, { cache: "no-store" }),
          fetch("/api/admin/flags", { cache: "no-store" }),
          fetch("/api/admin/attempts", { cache: "no-store" }),
          fetch(`/api/admin/users?${sParams.toString()}`, { cache: "no-store" }),
          fetch("/api/admin/users?role=admin", { cache: "no-store" }),
          fetch("/api/admin/audit-logs", { cache: "no-store" }),
        ]);

        if (cancelled) return;
        if (rPlatform.ok) {
          setPlatform((await rPlatform.json()) as PlatformApiResponse);
        }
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
        if (rStudents.ok) {
          const j = (await rStudents.json()) as { users: AdminUserRow[] };
          setStudents(j.users ?? []);
        }
        if (rAdmins.ok) {
          const j = (await rAdmins.json()) as { users: AdminUserRow[] };
          setAdminsList(j.users ?? []);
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
  }, [reloadTick, qSubject, qStatus, qSearch, studentSearch, studentStatus]);

  const refresh = () => setReloadTick((n) => n + 1);

  const activeSubjects = useMemo(
    () => (platform?.subjects ?? []).filter((s) => !s.isArchived),
    [platform]
  );

  const openFlagsCount = flags.filter((f) => f.status === "open").length;
  const activeSessionsCount =
    platform?.metrics.activeSessions ??
    attempts.filter((a) => a.status === "in_progress").length;

  const filteredAttempts = useMemo(() => {
    if (attemptFilter === "all") return attempts;
    return attempts.filter((a) => a.status === attemptFilter);
  }, [attempts, attemptFilter]);

  const navGroups: Array<{
    heading: string | null;
    items: Array<{ id: AdminModule; label: string; badge?: number }>;
  }> = [
    {
      heading: null,
      items: [{ id: "overview", label: "Overview" }],
    },
    {
      heading: "ACADEMIC MANAGEMENT",
      items: [
        { id: "subjects", label: "Subjects", badge: activeSubjects.length },
        { id: "questions", label: "Question Bank", badge: questionsTotal },
        { id: "practice_exams", label: "Practice Examinations" },
        { id: "full_mock", label: "Full Mock Examinations" },
      ],
    },
    {
      heading: "COMPETITIONS",
      items: [
        { id: "ranked_exams", label: "Ranked Examinations", badge: rankedExams.length },
        { id: "schedule", label: "Examination Schedule" },
        { id: "leaderboards", label: "Leaderboard Management" },
        {
          id: "attempt_monitoring",
          label: "Attempt Monitoring",
          badge: activeSessionsCount,
        },
      ],
    },
    {
      heading: "USER MANAGEMENT",
      items: [
        {
          id: "students",
          label: "Students",
          badge: platform?.metrics.registeredStudents ?? students.length,
        },
        { id: "administrators", label: "Administrators", badge: adminsList.length },
        { id: "user_reports", label: "User Reports", badge: openFlagsCount },
      ],
    },
    {
      heading: "PLATFORM",
      items: [
        { id: "analytics", label: "Analytics & Reports" },
        { id: "announcements", label: "Announcements" },
        { id: "ai_config", label: "AI Configuration" },
        { id: "settings", label: "Settings" },
        { id: "audit_logs", label: "Audit Logs", badge: auditLogs.length },
      ],
    },
  ];

  const currentModuleLabel =
    navGroups.flatMap((g) => g.items).find((i) => i.id === activeModule)?.label ??
    "Overview";

  // --- Handlers ---

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/platform", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resource: "subject",
        name: newSubjName,
        code: newSubjCode,
        field: newSubjField,
        description: newSubjDesc,
      }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(j.error ?? "Failed to create subject.");
      return;
    }
    setNewSubjName("");
    setNewSubjCode("");
    setNewSubjDesc("");
    setNotice("Subject created.");
    refresh();
  };

  const handleToggleSubjectArchive = async (s: StoredSubject) => {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/platform", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resource: "subject",
        subjectId: s.id,
        patch: { isArchived: !s.isArchived },
      }),
    });
    if (!res.ok) {
      setError("Failed to update subject.");
      return;
    }
    setNotice(s.isArchived ? `Restored ${s.name}.` : `Archived ${s.name}.`);
    refresh();
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        ...newQuestion,
        imageUrl: newQuestion.imageUrl.trim() || null,
      }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(j.error ?? "Failed to create question.");
      return;
    }
    setCreatingQuestionOpen(false);
    setNewQuestion({
      subject: "English",
      year: new Date().getFullYear(),
      topic: "",
      difficulty: "medium",
      instruction: "",
      prompt: "",
      imageUrl: "",
      options: { A: "", B: "", C: "", D: "" },
      correctOption: "A",
      explanation: "",
    });
    setNotice("Question added to Question Bank.");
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
          difficulty: editingQuestion.difficulty,
          imageUrl: editingQuestion.imageUrl,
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
    setNotice("Question updated and recorded in Audit Log.");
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
        reason: q.isActive ? "Archived by admin" : "Published by admin",
      }),
    });
    if (!res.ok) {
      setError("Unable to update question status.");
      return;
    }
    setNotice(q.isActive ? "Question archived." : "Question published.");
    refresh();
  };

  const handleTriggerImport = async () => {
    setImporting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import" }),
      });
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
          `/data verified: ${json.summary.validQuestions} valid questions, ${json.summary.issuesCount} issues.`
        );
      }
      refresh();
    } finally {
      setImporting(false);
    }
  };

  const handleCreateRankedExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!examTitle.trim()) {
      setError("Examination title is required.");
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
        sitting: "evening",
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
      setNotice("Ranked examination created and countdown activated.");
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
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(j.error ?? "Unable to update status.");
      return;
    }
    setNotice(`Examination status updated to "${status}".`);
    refresh();
  };

  const handleInvalidateAttempt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invalidatingAttempt || !invalidationReason.trim()) {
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
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(j.error ?? "Unable to invalidate attempt.");
      return;
    }
    setInvalidatingAttempt(null);
    setInvalidationReason("");
    setNotice("Attempt invalidated, preserved in history, and logged.");
    refresh();
  };

  const handleSuspendOrReactivate = async (
    u: AdminUserRow,
    action: "suspend" | "reactivate",
    reason = ""
  ) => {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, userId: u.id, reason }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(j.error ?? "Unable to update account status.");
      return;
    }
    setSuspendingStudent(null);
    setSuspendReason("");
    setNotice(
      action === "suspend"
        ? `Suspended ${u.displayName} (exam history preserved).`
        : `Reactivated ${u.displayName}.`
    );
    refresh();
  };

  const handleUpdateAdminRole = async (userId: string, adminRole: AdminRole) => {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "set_admin_role",
        userId,
        role: "admin",
        adminRole,
      }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(j.error ?? "Unable to update administrator role.");
      return;
    }
    setNotice("Administrator role updated and audited.");
    refresh();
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
          : "Dismissed and kept stored key",
      }),
    });
    if (!res.ok) {
      setError("Unable to resolve flag.");
      return;
    }
    setNotice(`Report marked as ${status}.`);
    refresh();
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/platform", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resource: "announcement",
        title: annTitle,
        body: annBody,
        audience: annAudience,
      }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(j.error ?? "Failed to publish announcement.");
      return;
    }
    setAnnTitle("");
    setAnnBody("");
    setNotice("Announcement published.");
    refresh();
  };

  const handleToggleAnnouncement = async (a: StoredAnnouncement) => {
    const res = await fetch("/api/admin/platform", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resource: "announcement",
        announcementId: a.id,
        isPublished: !a.isPublished,
      }),
    });
    if (res.ok) refresh();
  };

  const handleSavePlatformConfig = async (
    patch: Partial<Omit<PlatformConfig, "updatedAt">>,
    reason: string
  ) => {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/platform", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resource: "config", patch, reason }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(j.error ?? "Failed to save configuration.");
      return;
    }
    setNotice("Configuration saved and logged in Audit Logs.");
    refresh();
  };

  return (
    <div className="min-h-dvh bg-[#fafafa] text-neutral-950 flex flex-col lg:flex-row">
      {/* Grouped Control Room Sidebar — Monochrome Black & White */}
      <aside className="w-full lg:w-68 bg-white border-b lg:border-b-0 lg:border-r border-neutral-200 p-4 flex flex-col justify-between gap-4 shrink-0 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto">
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
            <Link href="/admin" className="inline-flex items-baseline gap-0.5">
              <span className="text-xl font-extrabold tracking-tight text-black">
                scrimm
              </span>
              <sub className="text-xs font-extrabold text-neutral-500 ml-0.5 uppercase tracking-wider">
                admin
              </sub>
            </Link>
            <Link
              href="/"
              className="text-xs font-semibold text-neutral-600 hover:text-black hover:underline"
            >
              Student App →
            </Link>
          </div>

          <nav className="space-y-1.5">
            {navGroups.map((group, gi) => {
              const groupKey = group.heading ?? `top-${gi}`;
              const hasActiveChild = group.items.some(
                (i) => i.id === activeModule
              );
              const isExpanded =
                !group.heading ||
                (openGroups[groupKey] ?? hasActiveChild);

              return (
                <div key={groupKey} className="space-y-1">
                  {group.heading && (
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setOpenGroups((prev) => ({
                          ...prev,
                          [groupKey]: !(prev[groupKey] ?? hasActiveChild),
                        }))
                      }
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[10px] font-extrabold uppercase tracking-wider text-neutral-500 hover:bg-neutral-100 hover:text-black transition-colors cursor-pointer"
                    >
                      <span>{group.heading}</span>
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                        aria-hidden="true"
                      >
                        <path
                          d="m6 9 6 6 6-6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  )}

                  {isExpanded && (
                    <div
                      className={`flex lg:flex-col gap-0.5 overflow-x-auto pb-1 lg:pb-0 ${
                        group.heading ? "lg:pl-2" : ""
                      }`}
                    >
                      {group.items.map((item) => {
                        const active = activeModule === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setActiveModule(item.id);
                              if (group.heading) {
                                setOpenGroups((prev) => ({
                                  ...prev,
                                  [groupKey]: true,
                                }));
                              }
                            }}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                              active
                                ? "bg-black text-white"
                                : "text-neutral-600 hover:bg-neutral-100 hover:text-black"
                            }`}
                          >
                            <span>{item.label}</span>
                            {item.badge !== undefined && item.badge > 0 && (
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                                  active
                                    ? "bg-white/20 text-white"
                                    : "bg-neutral-100 text-neutral-700"
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block rounded-xl bg-neutral-50 border border-neutral-200 p-3 text-xs space-y-2">
          <div className="space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-black truncate">
                {admin.fullName}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-black text-white text-[10px] font-bold shrink-0">
                {ADMIN_ROLE_LABELS[admin.adminRole ?? "super_admin"]}
              </span>
            </div>
            <div className="text-[11px] text-neutral-500 truncate">{admin.email}</div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await fetch("/api/admin/auth/logout", { method: "POST" });
              router.push("/admin/login");
              router.refresh();
            }}
            className="w-full py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-black hover:text-white text-[11px] font-bold text-neutral-800 transition-colors cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Control Room Area */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-black tracking-tight">
              {currentModuleLabel}
            </h1>
            <p className="text-xs sm:text-sm text-neutral-500">
              Scrimm Edu Central Control Room — Content, Exam Operations &amp; Platform Administration.
            </p>
          </div>
          <button
            type="button"
            onClick={refresh}
            className="px-4 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-bold text-black cursor-pointer"
          >
            Refresh
          </button>
        </header>

        {notice && (
          <div className="rounded-xl bg-neutral-900 text-white px-4 py-3 text-xs sm:text-sm font-medium">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-white border-2 border-black px-4 py-3 text-xs sm:text-sm text-black font-semibold">
            {error}
          </div>
        )}

        {/* 1. OVERVIEW — Metrics Overview Hero + Admin Shortcuts */}
        {activeModule === "overview" && (
          <div className="space-y-6">
            {/* Metrics Overview Banner (replaces hero banner) */}
            <section className="rounded-2xl bg-black text-white p-6 sm:p-7 space-y-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-widest text-neutral-400">
                    System Overview
                  </div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
                    Platform Metrics &amp; Live Activity
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveModule("attempt_monitoring")}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white text-black hover:bg-neutral-200 text-xs font-bold cursor-pointer transition-colors"
                >
                  <span className="w-2 h-2 rounded-full bg-black animate-pulse" />
                  <span>
                    Live: {activeSessionsCount}{" "}
                    {activeSessionsCount === 1 ? "student" : "students"} testing
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {[
                  {
                    label: "Registered students",
                    value: platform?.metrics.registeredStudents ?? students.length,
                    target: "students" as AdminModule,
                  },
                  {
                    label: "Available examinations",
                    value: rankedExams.length,
                    target: "ranked_exams" as AdminModule,
                  },
                  {
                    label: "Question bank",
                    value: questionsTotal,
                    target: "questions" as AdminModule,
                  },
                  {
                    label: "Active test sessions",
                    value: activeSessionsCount,
                    target: "attempt_monitoring" as AdminModule,
                  },
                ].map((stat) => (
                  <button
                    key={stat.label}
                    type="button"
                    onClick={() => setActiveModule(stat.target)}
                    className="text-left rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 p-4 transition-colors cursor-pointer"
                  >
                    <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                      {stat.value.toLocaleString()}
                    </div>
                    <div className="text-xs font-medium text-neutral-300 mt-1">
                      {stat.label}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Admin Shortcuts Row (4 crisp monochrome cards) */}
            <section className="space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-500">
                Admin Shortcuts
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    title: "Create Exam",
                    desc: "Configure ranked or mock exams",
                    onClick: () => setActiveModule("ranked_exams"),
                  },
                  {
                    title: "Add Questions",
                    desc: "Manual entry or bulk /data import",
                    onClick: () => {
                      setActiveModule("questions");
                      setCreatingQuestionOpen(true);
                    },
                  },
                  {
                    title: "Schedule Exam",
                    desc: "Morning & Evening WAT sittings",
                    onClick: () => setActiveModule("schedule"),
                  },
                  {
                    title: "Manage Users",
                    desc: "Students, roles & moderation",
                    onClick: () => setActiveModule("students"),
                  },
                ].map((shortcut) => (
                  <button
                    key={shortcut.title}
                    type="button"
                    onClick={shortcut.onClick}
                    className="text-left bg-white border border-neutral-200 hover:border-black rounded-2xl p-4 sm:p-5 transition-colors flex items-center justify-between gap-3 cursor-pointer shadow-2xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-extrabold text-black">
                        {shortcut.title}
                      </div>
                      <div className="text-xs text-neutral-500 truncate">
                        {shortcut.desc}
                      </div>
                    </div>
                    <span className="text-base font-bold text-black shrink-0">
                      →
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* System Alerts & Recent Audit */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-gray-900">
                  System Alerts
                </h2>
                <div className="space-y-2 text-xs">
                  <div className="rounded-xl bg-neutral-100 border border-neutral-300 px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-neutral-900 font-medium">
                      {openFlagsCount} open AI disagreement{" "}
                      {openFlagsCount === 1 ? "flag" : "flags"} awaiting review
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveModule("user_reports")}
                      className="font-bold text-amber-800 hover:underline cursor-pointer"
                    >
                      Review →
                    </button>
                  </div>
                  <div className="rounded-xl bg-neutral-100 border border-neutral-300 px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-neutral-900 font-medium">
                      AI Engine: {platform?.aiStatus.model ?? "loading"} (
                      {platform?.aiStatus.configured
                        ? "Live API key configured"
                        : "Local preview mode"}
                      )
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveModule("ai_config")}
                      className="font-bold text-black hover:underline cursor-pointer"
                    >
                      Configure →
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-gray-900">
                    Recent Audit Trail
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveModule("audit_logs")}
                    className="text-xs font-semibold text-black hover:underline cursor-pointer"
                  >
                    See all →
                  </button>
                </div>
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-gray-500">
                    No administrative actions recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {auditLogs.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate">
                          <strong className="text-black">{log.action}</strong>{" "}
                          — {log.reason}
                        </span>
                        <span className="text-[11px] text-gray-400 shrink-0">
                          {formatLagosDateTime(log.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 2. SUBJECTS */}
        {activeModule === "subjects" && (
          <div className="space-y-5">
            {can("manage_subjects") && (
              <form
                onSubmit={handleCreateSubject}
                className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-3 shadow-2xs"
              >
                <h2 className="text-sm font-extrabold text-gray-900">
                  Add New Subject
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    required
                    value={newSubjName}
                    onChange={(e) => setNewSubjName(e.target.value)}
                    placeholder="Subject name (e.g. Economics)"
                    className="rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={newSubjCode}
                    onChange={(e) => setNewSubjCode(e.target.value)}
                    placeholder="Code (e.g. ECO)"
                    className="rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  />
                  <select
                    value={newSubjField}
                    onChange={(e) =>
                      setNewSubjField(e.target.value as StoredSubject["field"])
                    }
                    className="rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  >
                    <option value="all">All Fields</option>
                    <option value="science">Science</option>
                    <option value="arts">Arts</option>
                    <option value="commercial">Commercial</option>
                  </select>
                  <button
                    type="submit"
                    className="rounded-xl bg-black hover:bg-neutral-800 text-white text-xs font-bold px-4 py-2 cursor-pointer"
                  >
                    Create Subject
                  </button>
                </div>
                <input
                  type="text"
                  value={newSubjDesc}
                  onChange={(e) => setNewSubjDesc(e.target.value)}
                  placeholder="Short syllabus description (optional)"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
                />
              </form>
            )}

            <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
              {(platform?.subjects ?? []).map((s) => (
                <div
                  key={s.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-neutral-100 text-black text-[10px] font-extrabold">
                        {s.code}
                      </span>
                      <span className="font-bold text-sm text-gray-900">
                        {s.name}
                      </span>
                      <span className="text-[11px] text-gray-500 capitalize">
                        ({s.field})
                      </span>
                      {s.isCompulsory && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                          Compulsory
                        </span>
                      )}
                      {s.isArchived && (
                        <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 text-[10px] font-bold">
                          Archived
                        </span>
                      )}
                    </div>
                    {s.description && (
                      <p className="text-xs text-gray-500">{s.description}</p>
                    )}
                  </div>
                  {can("manage_subjects") && !s.isCompulsory && (
                    <button
                      type="button"
                      onClick={() => void handleToggleSubjectArchive(s)}
                      className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold hover:bg-gray-50 cursor-pointer"
                    >
                      {s.isArchived ? "Restore" : "Archive"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. QUESTION BANK */}
        {activeModule === "questions" && (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={qSubject}
                  onChange={(e) => setQSubject(e.target.value)}
                  className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs"
                >
                  <option value="all">All Subjects</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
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
                  <option value="active">Published</option>
                  <option value="disabled">Archived / Disabled</option>
                  <option value="flagged">AI Flagged</option>
                </select>
                <input
                  type="search"
                  value={qSearch}
                  onChange={(e) => setQSearch(e.target.value)}
                  placeholder="Search question or topic..."
                  className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs w-56"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCreatingQuestionOpen(true)}
                  className="px-4 py-2 rounded-full bg-black hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer"
                >
                  + Add Question
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleTriggerImport()}
                  className="px-4 py-2 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-800 cursor-pointer"
                >
                  {importing ? "Importing..." : "Bulk Import /data"}
                </button>
              </div>
            </div>

            <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
              {questions.map((q) => (
                <div
                  key={q.sourceHash}
                  className="p-4 flex flex-wrap items-start justify-between gap-4"
                >
                  <div className="space-y-1 flex-1 min-w-[240px]">
                    <div className="flex items-center gap-2 flex-wrap text-[11px]">
                      <span className="font-bold text-black">
                        {q.subject} {q.year}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-semibold">
                        Key: {q.correctOption}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                          q.difficulty === "hard"
                            ? "bg-red-50 text-red-700"
                            : q.difficulty === "easy"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-neutral-100 text-neutral-800"
                        }`}
                      >
                        {q.difficulty}
                      </span>
                      {q.topic && (
                        <span className="text-gray-500">• {q.topic}</span>
                      )}
                      {!q.isActive && (
                        <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
                          Archived
                        </span>
                      )}
                      {q.aiFlagged && (
                        <span className="px-2 py-0.5 rounded-full bg-neutral-900 text-white font-bold">
                          AI Flagged
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-gray-800 line-clamp-2">
                      {q.prompt}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewQuestion(q)}
                      className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-neutral-100/50 hover:bg-neutral-100 text-black text-xs font-semibold cursor-pointer"
                    >
                      Preview
                    </button>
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
                      {q.isActive ? "Archive" : "Publish"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. PRACTICE EXAMINATIONS CONFIG */}
        {activeModule === "practice_exams" && platform && (
          <div className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-4 shadow-2xs max-w-2xl">
            <h2 className="text-sm font-extrabold text-gray-900">
              Practice Examination Defaults
            </h2>
            <div className="space-y-3 text-xs">
              <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-gray-100">
                <div>
                  <div className="font-bold text-gray-900">
                    Enable instant feedback by default
                  </div>
                  <div className="text-gray-500">
                    Practice tests never contribute to Official or Personal Best leaderboards.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={platform.config.practiceInstantFeedbackDefault}
                  onChange={(e) =>
                    void handleSavePlatformConfig(
                      { practiceInstantFeedbackDefault: e.target.checked },
                      "Updated practice instant feedback default"
                    )
                  }
                />
              </label>

              <label className="block space-y-1">
                <span className="font-bold text-gray-700">
                  Default questions per practice session
                </span>
                <input
                  type="number"
                  min={10}
                  max={100}
                  defaultValue={platform.config.practiceDefaultCount}
                  onBlur={(e) =>
                    void handleSavePlatformConfig(
                      { practiceDefaultCount: Number(e.target.value) || 40 },
                      "Updated default practice question count"
                    )
                  }
                  className="w-40 rounded-xl border border-gray-200 px-3 py-2 text-xs"
                />
              </label>
            </div>
          </div>
        )}

        {/* 5. FULL MOCK EXAMINATIONS CONFIG */}
        {activeModule === "full_mock" && platform && (
          <div className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-4 shadow-2xs max-w-2xl">
            <h2 className="text-sm font-extrabold text-gray-900">
              JAMB UTME Full Mock Configuration
            </h2>
            <p className="text-xs text-gray-600">
              Use of English is always compulsory. Each chosen subject is normalized to 100 marks (total 400).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1">
                <span className="font-bold text-gray-700">Duration (minutes)</span>
                <input
                  type="number"
                  defaultValue={platform.config.mockDurationMinutes}
                  onBlur={(e) =>
                    void handleSavePlatformConfig(
                      { mockDurationMinutes: Number(e.target.value) || 120 },
                      "Updated Full Mock duration"
                    )
                  }
                  className="w-full rounded-xl border border-gray-200 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-gray-700">English Questions</span>
                <input
                  type="number"
                  defaultValue={platform.config.mockEnglishCount}
                  onBlur={(e) =>
                    void handleSavePlatformConfig(
                      { mockEnglishCount: Number(e.target.value) || 60 },
                      "Updated Full Mock English count"
                    )
                  }
                  className="w-full rounded-xl border border-gray-200 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-gray-700">
                  Questions per Elective Subject
                </span>
                <input
                  type="number"
                  defaultValue={platform.config.mockElectiveCount}
                  onBlur={(e) =>
                    void handleSavePlatformConfig(
                      { mockElectiveCount: Number(e.target.value) || 40 },
                      "Updated Full Mock elective count"
                    )
                  }
                  className="w-full rounded-xl border border-gray-200 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-gray-700">Max Subjects</span>
                <input
                  type="number"
                  min={1}
                  max={4}
                  defaultValue={platform.config.mockMaxSubjects}
                  onBlur={(e) =>
                    void handleSavePlatformConfig(
                      { mockMaxSubjects: Number(e.target.value) || 4 },
                      "Updated Full Mock max subjects"
                    )
                  }
                  className="w-full rounded-xl border border-gray-200 px-3 py-2"
                />
              </label>
            </div>
          </div>
        )}

        {/* 6. RANKED EXAMINATIONS */}
        {activeModule === "ranked_exams" && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateRankedExam}
              className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-4 shadow-2xs"
            >
              <h2 className="text-sm font-extrabold text-gray-900">
                Create Ranked Examination
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-gray-700">Title</span>
                  <input
                    type="text"
                    required
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="e.g. Week 1 UTME Ranked Mock"
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-gray-700">Type</span>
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
                    <span className="text-xs font-semibold text-gray-700">
                      Subject
                    </span>
                    <select
                      value={examSubject}
                      onChange={(e) => setExamSubject(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
                    >
                      {activeSubjects.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-gray-700">
                    Duration (min)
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
                    Questions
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
                <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-black">
                    Morning Sitting (Africa/Lagos)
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

                <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3.5 space-y-2">
                  <label className="flex items-center justify-between text-xs font-bold text-black">
                    <span>Evening Sitting (Africa/Lagos)</span>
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
                className="px-5 py-2.5 rounded-full bg-black hover:bg-neutral-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {creatingExam ? "Creating..." : "Schedule & Publish Ranked Exam"}
              </button>
            </form>

            <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
              {rankedExams.length === 0 ? (
                <div className="p-6 text-xs text-gray-500">
                  No ranked examinations created yet.
                </div>
              ) : (
                rankedExams.map((exam) => (
                  <div
                    key={exam.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-gray-900">
                          {exam.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-black text-[10px] font-bold uppercase">
                          {exam.status}
                        </span>
                        <span className="text-[11px] text-gray-500">
                          {exam.totalQuestions} Qs • {exam.durationMinutes} min
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-500">
                        Participants: {exam.stats.total} ({exam.stats.submitted}{" "}
                        submitted, {exam.stats.inProgress} active,{" "}
                        {exam.stats.invalidated} invalidated)
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          "scheduled",
                          "open",
                          "closed",
                          "published",
                          "cancelled",
                        ] as RankedExamStatus[]
                      ).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={exam.status === st}
                          onClick={() => void handleUpdateExamStatus(exam.id, st)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                            exam.status === st
                              ? "bg-black text-white cursor-default"
                              : "border border-gray-200 bg-white hover:bg-gray-50 text-gray-700"
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 7. EXAMINATION SCHEDULE */}
        {activeModule === "schedule" && (
          <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
            <div className="p-4 flex items-center justify-between">
              <div className="text-sm font-extrabold text-gray-900">
                Morning &amp; Evening Sitting Schedule (Africa/Lagos)
              </div>
              <button
                type="button"
                onClick={() => setActiveModule("ranked_exams")}
                className="px-4 py-1.5 rounded-full bg-black text-white text-xs font-bold cursor-pointer"
              >
                + Schedule New Exam
              </button>
            </div>
            {rankedExams.length === 0 ? (
              <div className="p-6 text-xs text-gray-500">
                No sittings scheduled yet.
              </div>
            ) : (
              rankedExams.map((exam) => (
                <div key={exam.id} className="p-4 space-y-2">
                  <div className="font-bold text-sm text-gray-900">
                    {exam.title}{" "}
                    <span className="text-[11px] font-semibold text-black uppercase ml-1">
                      ({exam.status})
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {exam.windows.map((w) => (
                      <div
                        key={w.id}
                        className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 text-xs space-y-0.5"
                      >
                        <div className="font-bold text-black capitalize">
                          {w.sitting} Sitting
                        </div>
                        <div className="text-gray-700">
                          Opens: {formatLagosDateTime(w.opensAt)} WAT
                        </div>
                        <div className="text-gray-600">
                          Latest start: {formatLagosDateTime(w.latestStartAt)} WAT
                        </div>
                        <div className="text-gray-600">
                          Closes: {formatLagosDateTime(w.closesAt)} WAT
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* 8. LEADERBOARD MANAGEMENT */}
        {activeModule === "leaderboards" && (
          <div className="space-y-4">
            <div className="rounded-xl bg-neutral-100 border border-neutral-300 px-4 py-3 text-xs text-neutral-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                Leaderboards are derived directly from immutable server-graded attempts. To remove a suspicious entry, invalidate the attempt in Attempt Monitoring.
              </span>
              <button
                type="button"
                onClick={() => setActiveModule("attempt_monitoring")}
                className="font-bold text-black hover:underline cursor-pointer"
              >
                Go to Attempt Monitoring →
              </button>
            </div>
            <LeaderboardView isAuthenticated />
          </div>
        )}

        {/* 9. LIVE ATTEMPT MONITORING */}
        {activeModule === "attempt_monitoring" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-full bg-white border border-gray-200 p-1">
                {(["all", "in_progress", "submitted", "invalidated"] as const).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setAttemptFilter(st)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize cursor-pointer ${
                        attemptFilter === st
                          ? "bg-black text-white"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      {st.replace("_", " ")}
                    </button>
                  )
                )}
              </div>
              <span className="text-xs text-gray-500">
                Admins can inspect &amp; invalidate with a mandatory reason; student answers &amp; scores cannot be manually edited.
              </span>
            </div>

            <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs">
              {filteredAttempts.length === 0 ? (
                <div className="p-6 text-xs text-gray-500">
                  No examination sessions match this filter.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 border-b border-gray-100 text-gray-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Student</th>
                        <th className="px-4 py-3 font-semibold">Examination</th>
                        <th className="px-4 py-3 font-semibold">Sitting</th>
                        <th className="px-4 py-3 font-semibold">Started</th>
                        <th className="px-4 py-3 font-semibold">Remaining / Time</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Flags</th>
                        <th className="px-4 py-3 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filteredAttempts.map((a) => {
                        const remSec =
                          a.status === "in_progress"
                            ? Math.max(
                                0,
                                Math.floor(
                                  (new Date(a.deadlineAt).getTime() - nowMs) / 1000
                                )
                              )
                            : 0;
                        const suspiciousFast =
                          (a.status === "submitted" ||
                            a.status === "auto_submitted") &&
                          a.timeTakenSeconds < 60 &&
                          a.percentage >= 80;
                        return (
                          <tr key={a.id}>
                            <td className="px-4 py-3">
                              <div className="font-bold text-gray-900">
                                {a.userDisplayName}
                              </div>
                              <div className="text-[11px] text-gray-400">
                                {a.userEmail ?? ""}
                              </div>
                            </td>
                            <td className="px-4 py-3 capitalize">
                              {a.mode} • {a.subjects.slice(0, 2).join(", ")}
                              {a.subjects.length > 2
                                ? ` +${a.subjects.length - 2}`
                                : ""}
                            </td>
                            <td className="px-4 py-3 capitalize">
                              {a.sitting ?? "—"}
                            </td>
                            <td className="px-4 py-3 text-gray-600">
                              {formatLagosDateTime(a.startedAt)}
                            </td>
                            <td className="px-4 py-3 tabular-nums font-semibold">
                              {a.status === "in_progress"
                                ? `${formatDurationCompact(remSec)} left`
                                : formatDurationCompact(a.timeTakenSeconds)}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  a.status === "invalidated"
                                    ? "bg-red-100 text-red-700"
                                    : a.status === "in_progress"
                                      ? "bg-emerald-100 text-emerald-700"
                                      : "bg-neutral-100 text-black"
                                }`}
                              >
                                {a.status === "in_progress" ? "Active" : a.status}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              {suspiciousFast ? (
                                <span className="px-2 py-0.5 rounded-full bg-neutral-900 text-white text-[10px] font-bold">
                                  Fast High Score
                                </span>
                              ) : a.invalidation ? (
                                <span className="text-[11px] text-red-600">
                                  {a.invalidation.reason}
                                </span>
                              ) : (
                                <span className="text-gray-400">Normal</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {a.status !== "invalidated" &&
                                can("invalidate_attempts") && (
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
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 10. STUDENTS */}
        {activeModule === "students" && (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200/80 rounded-2xl p-4 flex flex-wrap items-center gap-3">
              <input
                type="search"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search by name, display name, or email..."
                className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs w-72"
              />
              <select
                value={studentStatus}
                onChange={(e) =>
                  setStudentStatus(
                    e.target.value as "all" | "active" | "suspended"
                  )
                }
                className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs"
              >
                <option value="all">All Accounts</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs">
              {students.length === 0 ? (
                <div className="p-6 text-xs text-gray-500">
                  No student accounts found.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 border-b border-gray-100 text-gray-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Student</th>
                        <th className="px-4 py-3 font-semibold">Email (Admin Only)</th>
                        <th className="px-4 py-3 font-semibold">Registered</th>
                        <th className="px-4 py-3 font-semibold">Exams</th>
                        <th className="px-4 py-3 font-semibold">Leaderboard</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {students.map((s) => {
                        const isSuspended = s.accountStatus === "suspended";
                        return (
                          <tr key={s.id}>
                            <td className="px-4 py-3">
                              <div className="font-bold text-gray-900">
                                {s.fullName}
                              </div>
                              <div className="text-[11px] text-gray-500">
                                @{s.displayName}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-gray-600">{s.email}</td>
                            <td className="px-4 py-3 text-gray-500">
                              {new Date(s.createdAt).toLocaleDateString()}
                            </td>
                            <td className="px-4 py-3">
                              {s.examStats.total} ({s.examStats.ranked} ranked)
                            </td>
                            <td className="px-4 py-3">
                              {s.leaderboardOptOut ? "Opted out" : "Public"}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  isSuspended
                                    ? "bg-red-100 text-red-700"
                                    : "bg-emerald-100 text-emerald-700"
                                }`}
                              >
                                {isSuspended ? "Suspended" : "Active"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right space-x-1.5">
                              <button
                                type="button"
                                onClick={() => setInspectingStudent(s)}
                                className="px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 font-semibold cursor-pointer"
                              >
                                Inspect
                              </button>
                              {can("manage_students") &&
                                (isSuspended ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSuspendOrReactivate(
                                        s,
                                        "reactivate"
                                      )
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold cursor-pointer"
                                  >
                                    Reactivate
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSuspendingStudent(s);
                                      setSuspendReason("");
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 font-semibold cursor-pointer"
                                  >
                                    Suspend
                                  </button>
                                ))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 11. ADMINISTRATORS & RBAC */}
        {activeModule === "administrators" && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {ADMIN_ROLES.map((r) => (
                <div
                  key={r}
                  className="bg-white border border-gray-200/80 rounded-2xl p-4 space-y-1 shadow-2xs"
                >
                  <div className="text-xs font-extrabold text-black">
                    {ADMIN_ROLE_LABELS[r]}
                  </div>
                  <p className="text-[11px] text-gray-600 leading-relaxed">
                    {ADMIN_ROLE_DESCRIPTIONS[r]}
                  </p>
                </div>
              ))}
            </div>

            <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
              {adminsList.map((a) => (
                <div
                  key={a.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-sm text-gray-900">
                      {a.fullName}
                    </div>
                    <div className="text-xs text-gray-500">{a.email}</div>
                  </div>
                  {can("manage_admins") ? (
                    <select
                      value={a.adminRole ?? "super_admin"}
                      onChange={(e) =>
                        void handleUpdateAdminRole(
                          a.id,
                          e.target.value as AdminRole
                        )
                      }
                      className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs font-semibold"
                    >
                      {ADMIN_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ADMIN_ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-neutral-100 text-black text-xs font-bold">
                      {ADMIN_ROLE_LABELS[a.adminRole ?? "super_admin"]}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 12. USER REPORTS & AI DISAGREEMENT FLAGS */}
        {activeModule === "user_reports" && (
          <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
            {flags.length === 0 ? (
              <div className="p-6 text-xs text-gray-500">
                No AI disagreement flags or user reports right now.
              </div>
            ) : (
              flags.map((flag) => (
                <div key={flag.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-gray-900">
                        {flag.subject} {flag.year}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-semibold">
                        Stored: {flag.storedOption}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-neutral-900 text-white font-bold">
                        AI Suggested: {flag.aiSuggestedOption}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-black text-[10px] font-bold uppercase">
                        {flag.status}
                      </span>
                    </div>
                    <span className="text-[11px] text-gray-400">
                      {flag.aiModel}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 bg-gray-50 rounded-xl p-3">
                    {flag.aiExcerpt}
                  </p>
                  {flag.status === "open" && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleResolveFlag(flag, "resolved", true)}
                        className="px-3.5 py-1.5 rounded-lg bg-black text-white text-xs font-bold cursor-pointer"
                      >
                        Accept AI Answer ({flag.aiSuggestedOption})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleResolveFlag(flag, "dismissed", false)
                        }
                        className="px-3.5 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold cursor-pointer"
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

        {/* 13. ANALYTICS & REPORTS */}
        {activeModule === "analytics" && platform && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: "Completed Attempts",
                value: platform.metrics.completedAttempts,
              },
              {
                label: "Ranked Attempts",
                value: platform.metrics.rankedAttempts,
              },
              {
                label: "Full Mock Attempts",
                value: platform.metrics.mockAttempts,
              },
              {
                label: "Platform Avg Score",
                value: `${platform.metrics.avgPercentage}%`,
              },
            ].map((m) => (
              <div
                key={m.label}
                className="bg-white border border-gray-200/80 rounded-2xl p-5 shadow-2xs"
              >
                <div className="text-2xl font-extrabold text-gray-900">
                  {m.value}
                </div>
                <div className="text-xs font-semibold text-gray-500 mt-1">
                  {m.label}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 14. ANNOUNCEMENTS */}
        {activeModule === "announcements" && (
          <div className="space-y-5">
            {can("manage_announcements") && (
              <form
                onSubmit={handleCreateAnnouncement}
                className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-3 shadow-2xs"
              >
                <h2 className="text-sm font-extrabold text-gray-900">
                  Publish Platform Announcement
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Announcement title"
                    className="sm:col-span-2 rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  />
                  <select
                    value={annAudience}
                    onChange={(e) =>
                      setAnnAudience(
                        e.target.value as StoredAnnouncement["audience"]
                      )
                    }
                    className="rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  >
                    <option value="all">All Users</option>
                    <option value="students">Students Only</option>
                    <option value="admins">Admins Only</option>
                  </select>
                </div>
                <textarea
                  required
                  rows={3}
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Write announcement message..."
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-black hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer"
                >
                  Publish Notice
                </button>
              </form>
            )}

            <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
              {(platform?.announcements ?? []).length === 0 ? (
                <div className="p-6 text-xs text-gray-500">
                  No announcements published yet.
                </div>
              ) : (
                (platform?.announcements ?? []).map((a) => (
                  <div
                    key={a.id}
                    className="p-4 flex flex-wrap items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-gray-900">
                          {a.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-black text-[10px] font-bold uppercase">
                          {a.audience}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            a.isPublished
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          {a.isPublished ? "Published" : "Hidden"}
                        </span>
                      </div>
                      <p className="text-xs text-gray-600">{a.body}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleAnnouncement(a)}
                      className="px-3 py-1 rounded-lg border border-gray-200 text-xs font-semibold cursor-pointer"
                    >
                      {a.isPublished ? "Unpublish" : "Publish"}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 15. AI CONFIGURATION */}
        {activeModule === "ai_config" && platform && (
          <div className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-4 shadow-2xs max-w-2xl">
            <h2 className="text-sm font-extrabold text-gray-900">
              AI Explanation Controls
            </h2>
            <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3.5 text-xs space-y-1">
              <div>
                <strong>Active Model (AI_MODEL):</strong> {platform.aiStatus.model}
              </div>
              <div>
                <strong>Provider:</strong> {platform.aiStatus.provider}
              </div>
              <div className="text-gray-500">
                API keys remain strictly server-side. AI explanations are permanently disabled during active mocks and open ranked examinations.
              </div>
            </div>
            <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-gray-100 text-xs">
              <span className="font-bold text-gray-800">
                Allow AI Explanations in Practice Mode
              </span>
              <input
                type="checkbox"
                checked={platform.config.aiEnabledInPractice}
                onChange={(e) =>
                  void handleSavePlatformConfig(
                    { aiEnabledInPractice: e.target.checked },
                    "Toggled AI explanations in Practice Mode"
                  )
                }
              />
            </label>
            <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-gray-100 text-xs">
              <span className="font-bold text-gray-800">
                Allow AI Explanations on Post-Exam Review
              </span>
              <input
                type="checkbox"
                checked={platform.config.aiEnabledInReview}
                onChange={(e) =>
                  void handleSavePlatformConfig(
                    { aiEnabledInReview: e.target.checked },
                    "Toggled AI explanations in Review Mode"
                  )
                }
              />
            </label>
          </div>
        )}

        {/* 16. PLATFORM SETTINGS */}
        {activeModule === "settings" && platform && (
          <div className="bg-white border border-gray-200/80 rounded-2xl p-5 space-y-4 shadow-2xs max-w-2xl text-xs">
            <h2 className="text-sm font-extrabold text-gray-900">
              Platform-Wide Settings
            </h2>
            <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-gray-100">
              <div>
                <div className="font-bold text-gray-900">
                  Allow Public Student Registration
                </div>
                <div className="text-gray-500">
                  Disable temporarily to pause new candidate sign-ups.
                </div>
              </div>
              <input
                type="checkbox"
                checked={platform.config.allowPublicRegistration}
                onChange={(e) =>
                  void handleSavePlatformConfig(
                    { allowPublicRegistration: e.target.checked },
                    "Updated public registration setting"
                  )
                }
              />
            </label>
            <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-gray-100">
              <div>
                <div className="font-bold text-gray-900">Maintenance Mode</div>
                <div className="text-gray-500">
                  Display maintenance notice while keeping Scrimm Admin accessible.
                </div>
              </div>
              <input
                type="checkbox"
                checked={platform.config.maintenanceMode}
                onChange={(e) =>
                  void handleSavePlatformConfig(
                    { maintenanceMode: e.target.checked },
                    "Toggled platform maintenance mode"
                  )
                }
              />
            </label>
          </div>
        )}

        {/* 17. AUDIT LOGS */}
        {activeModule === "audit_logs" && (
          <div className="bg-white border border-gray-200/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-gray-100">
            {auditLogs.length === 0 ? (
              <div className="p-6 text-xs text-gray-500">
                No audit logs recorded yet.
              </div>
            ) : (
              auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-4 flex flex-wrap items-start justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-black">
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

      {/* MODAL: Add Question Manually */}
      {creatingQuestionOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateQuestion}
            className="bg-white rounded-2xl max-w-xl w-full p-5 space-y-3 max-h-[90dvh] overflow-y-auto shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-gray-900">
                Add Question to Bank
              </h3>
              <button
                type="button"
                onClick={() => setCreatingQuestionOpen(false)}
                className="text-xs text-gray-500 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={newQuestion.subject}
                onChange={(e) =>
                  setNewQuestion({ ...newQuestion, subject: e.target.value })
                }
                className="rounded-xl border border-gray-200 px-3 py-2 text-xs"
              >
                {activeSubjects.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={newQuestion.year}
                onChange={(e) =>
                  setNewQuestion({
                    ...newQuestion,
                    year: Number(e.target.value),
                  })
                }
                className="rounded-xl border border-gray-200 px-3 py-2 text-xs"
              />
              <select
                value={newQuestion.difficulty}
                onChange={(e) =>
                  setNewQuestion({
                    ...newQuestion,
                    difficulty: e.target.value as QuestionDifficulty,
                  })
                }
                className="rounded-xl border border-gray-200 px-3 py-2 text-xs"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <input
              type="text"
              value={newQuestion.topic}
              onChange={(e) =>
                setNewQuestion({ ...newQuestion, topic: e.target.value })
              }
              placeholder="Topic (e.g. Algebra, Comprehension)"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
            />
            <textarea
              required
              rows={3}
              value={newQuestion.prompt}
              onChange={(e) =>
                setNewQuestion({ ...newQuestion, prompt: e.target.value })
              }
              placeholder="Question prompt (supports LaTeX $...$)"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={newQuestion.imageUrl}
              onChange={(e) =>
                setNewQuestion({ ...newQuestion, imageUrl: e.target.value })
              }
              placeholder="Optional image URL (e.g. /images/questions/diagram.svg)"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {OPTION_KEYS.map((k) => (
                <input
                  key={k}
                  type="text"
                  required
                  value={newQuestion.options[k]}
                  onChange={(e) =>
                    setNewQuestion({
                      ...newQuestion,
                      options: { ...newQuestion.options, [k]: e.target.value },
                    })
                  }
                  placeholder={`Option ${k}`}
                  className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs"
                />
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={newQuestion.correctOption}
                onChange={(e) =>
                  setNewQuestion({
                    ...newQuestion,
                    correctOption: e.target.value as OptionKey,
                  })
                }
                className="rounded-xl border border-gray-200 px-3 py-2 text-xs"
              >
                {OPTION_KEYS.map((k) => (
                  <option key={k} value={k}>
                    Correct Option: {k}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={newQuestion.explanation}
              onChange={(e) =>
                setNewQuestion({ ...newQuestion, explanation: e.target.value })
              }
              placeholder="Official explanation (optional)"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreatingQuestionOpen(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-black text-white text-xs font-bold cursor-pointer"
              >
                Save Question
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Student View Preview */}
      {previewQuestion && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 space-y-4 max-h-[90dvh] overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <div className="text-xs font-extrabold text-black">
                Student Preview • {previewQuestion.subject} {previewQuestion.year}
              </div>
              <button
                type="button"
                onClick={() => setPreviewQuestion(null)}
                className="text-xs font-semibold text-gray-500 cursor-pointer"
              >
                Close
              </button>
            </div>
            {previewQuestion.instruction && (
              <p className="text-xs italic text-gray-500">
                {previewQuestion.instruction}
              </p>
            )}
            <div className="text-sm font-semibold text-gray-900">
              <MathText text={previewQuestion.prompt} />
            </div>
            {previewQuestion.imageUrl && (
              <QuestionImageCanvas
                src={previewQuestion.imageUrl}
                alt="Question diagram preview"
              />
            )}
            <div className="space-y-2">
              {OPTION_KEYS.map((k) => (
                <div
                  key={k}
                  className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                    previewQuestion.correctOption === k
                      ? "border-emerald-400 bg-emerald-50/60 font-semibold text-emerald-900"
                      : "border-gray-200 text-gray-700"
                  }`}
                >
                  <span className="font-bold">{k}.</span>
                  <MathText text={previewQuestion.options[k]} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Edit Question */}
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
                className="text-xs text-gray-500 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={editingQuestion.topic}
                onChange={(e) =>
                  setEditingQuestion({ ...editingQuestion, topic: e.target.value })
                }
                placeholder="Topic"
                className="rounded-xl border border-gray-200 px-3 py-2 text-xs"
              />
              <select
                value={editingQuestion.difficulty}
                onChange={(e) =>
                  setEditingQuestion({
                    ...editingQuestion,
                    difficulty: e.target.value as QuestionDifficulty,
                  })
                }
                className="rounded-xl border border-gray-200 px-3 py-2 text-xs"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <textarea
              rows={3}
              value={editingQuestion.prompt}
              onChange={(e) =>
                setEditingQuestion({ ...editingQuestion, prompt: e.target.value })
              }
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {OPTION_KEYS.map((k) => (
                <input
                  key={k}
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
                  className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs"
                />
              ))}
            </div>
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
                  Correct Option: {k}
                </option>
              ))}
            </select>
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
                className="px-5 py-2 rounded-xl bg-black text-white text-xs font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Inspect Student Profile */}
      {inspectingStudent && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3 shadow-xl text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <h3 className="text-sm font-extrabold text-gray-900">
                Student Profile — {inspectingStudent.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setInspectingStudent(null)}
                className="text-gray-500 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 bg-gray-50 rounded-xl p-3">
              <div>
                <span className="text-gray-500">Display Name:</span>{" "}
                <strong>{inspectingStudent.displayName}</strong>
              </div>
              <div>
                <span className="text-gray-500">Email:</span>{" "}
                <strong>{inspectingStudent.email}</strong>
              </div>
              <div>
                <span className="text-gray-500">Field:</span>{" "}
                <strong className="capitalize">
                  {inspectingStudent.field ?? "Not set"}
                </strong>
              </div>
              <div>
                <span className="text-gray-500">Target Score:</span>{" "}
                <strong>{inspectingStudent.targetScore ?? "Not set"}</strong>
              </div>
              <div>
                <span className="text-gray-500">Leaderboard:</span>{" "}
                <strong>
                  {inspectingStudent.leaderboardOptOut ? "Opted out" : "Visible"}
                </strong>
              </div>
              <div>
                <span className="text-gray-500">Best Score:</span>{" "}
                <strong>
                  {inspectingStudent.examStats.bestScore !== null
                    ? `${inspectingStudent.examStats.bestScore}%`
                    : "—"}
                </strong>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="font-bold text-gray-800">
                Recent Examination History
              </div>
              {attempts
                .filter((a) => a.userId === inspectingStudent.id)
                .slice(0, 5)
                .map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between border border-gray-100 rounded-lg px-3 py-2"
                  >
                    <span className="capitalize">
                      {a.mode} • {a.status}
                    </span>
                    <strong>
                      {a.category === "full_mock"
                        ? `${a.score}/${a.maxScore}`
                        : `${a.percentage}%`}
                    </strong>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Suspend Student */}
      {suspendingStudent && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSuspendOrReactivate(
                suspendingStudent,
                "suspend",
                suspendReason
              );
            }}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl"
          >
            <h3 className="text-sm font-extrabold text-gray-900">
              Suspend Student Account
            </h3>
            <p className="text-xs text-gray-600">
              Suspending <strong>{suspendingStudent.fullName}</strong> revokes
              active sessions immediately without deleting their examination
              history.
            </p>
            <textarea
              required
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Mandatory reason for suspension..."
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuspendingStudent(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
              >
                Suspend Account
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Invalidate Attempt */}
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
              <strong>{invalidatingAttempt.userDisplayName}</strong>&apos;s
              attempt excludes it from public leaderboards while preserving the
              original record and logging this action.
            </p>
            <textarea
              required
              rows={3}
              value={invalidationReason}
              onChange={(e) => setInvalidationReason(e.target.value)}
              placeholder="Mandatory reason for invalidation..."
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInvalidatingAttempt(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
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
