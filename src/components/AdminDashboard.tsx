"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { LeaderboardView } from "@/components/LeaderboardView";
import { MathText } from "@/components/MathText";
import { QuestionImageCanvas } from "@/components/QuestionImageCanvas";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";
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
  SubjectYearBucket,
} from "@/lib/admin-questions";
import type { StoredSupportReport } from "@/lib/support-store";
import type { PublicAdmin } from "@/lib/admin-store";
import type { StoredQuestionFlag } from "@/lib/ai-explain";
import type { CsvImportReport } from "@/lib/csv-importer";
import type { JsonImportReport } from "@/lib/json-importer";
import type {
  StoredAuditLog,
  StoredExamAttempt,
  StoredExamWindow,
  StoredRankedExam,
} from "@/lib/exam-store";
import { formatDurationCompact } from "@/lib/leaderboard-shared";
import type { SubmissionQueueStats } from "@/lib/submission-queue";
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
  queueStats?: SubmissionQueueStats;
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
  const adminTheme = useSyncExternalStore<"dark" | "light">(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      window.addEventListener("scrimm-admin-theme", onStoreChange);
      return () => {
        window.removeEventListener("storage", onStoreChange);
        window.removeEventListener("scrimm-admin-theme", onStoreChange);
      };
    },
    () => {
      try {
        return window.localStorage.getItem("scrimm_admin_theme") === "light"
          ? "light"
          : "dark";
      } catch {
        return "dark";
      }
    },
    () => "dark"
  );
  const [quickSearch, setQuickSearch] = useState("");
  const [activeModule, setActiveModule] = useState<AdminModule>("overview");

  const toggleAdminTheme = () => {
    const next = adminTheme === "dark" ? "light" : "dark";
    try {
      window.localStorage.setItem("scrimm_admin_theme", next);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event("scrimm-admin-theme"));
  };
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
  const [questionYears, setQuestionYears] = useState<number[]>([]);
  const [subjectYearBreakdown, setSubjectYearBreakdown] = useState<
    Record<string, SubjectYearBucket[]>
  >({});
  const [subjectSearch, setSubjectSearch] = useState("");
  const [subjectsPerPage, setSubjectsPerPage] = useState(12);
  const [subjectsPage, setSubjectsPage] = useState(1);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [addSubjectOpen, setAddSubjectOpen] = useState(false);
  const [flags, setFlags] = useState<StoredQuestionFlag[]>([]);
  const [supportReports, setSupportReports] = useState<StoredSupportReport[]>([]);
  const [attempts, setAttempts] = useState<AdminAttemptRow[]>([]);
  const [students, setStudents] = useState<AdminUserRow[]>([]);
  const [adminsList, setAdminsList] = useState<AdminUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<StoredAuditLog[]>([]);

  // Filters
  const [qSubject, setQSubject] = useState("all");
  const [qYear, setQYear] = useState<string>("all");
  const [qStatus, setQStatus] = useState<"all" | "active" | "disabled" | "flagged">("all");
  const [qSearch, setQSearch] = useState("");

  // CSV / JSON Import modal state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<"csv" | "json">("csv");
  const [csvText, setCsvText] = useState("");
  const [csvReport, setCsvReport] = useState<CsvImportReport | null>(null);
  const [jsonText, setJsonText] = useState("");
  const [jsonDefaultSubject, setJsonDefaultSubject] = useState("English");
  const [jsonSkipNovels, setJsonSkipNovels] = useState(true);
  const [jsonReport, setJsonReport] = useState<JsonImportReport | null>(null);
  const [csvLoading, setCsvLoading] = useState(false);
  const [drainingQueue, setDrainingQueue] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentStatus, setStudentStatus] = useState<"all" | "active" | "suspended">("all");
  const [attemptFilter, setAttemptFilter] = useState<"all" | "in_progress" | "submitted" | "invalidated">("all");

  // Modals
  const [editingQuestion, setEditingQuestion] = useState<AdminQuestionItem | null>(null);
  const [previewQuestion, setPreviewQuestion] = useState<AdminQuestionItem | null>(null);
  const [creatingQuestionOpen, setCreatingQuestionOpen] = useState(false);
  const [expandedQuestionYears, setExpandedQuestionYears] = useState<
    Record<string, boolean>
  >({});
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
          year: qYear,
          status: qStatus,
          search: qSearch,
          limit: "120",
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
          rReports,
          rAttempts,
          rStudents,
          rAdmins,
          rLogs,
        ] = await Promise.all([
          fetch("/api/admin/platform", { cache: "no-store" }),
          fetch("/api/admin/ranked-exams", { cache: "no-store" }),
          fetch(`/api/admin/questions?${qParams.toString()}`, { cache: "no-store" }),
          fetch("/api/admin/flags", { cache: "no-store" }),
          fetch("/api/admin/reports", { cache: "no-store" }),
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
            years?: number[];
            subjectYearBreakdown?: Record<string, SubjectYearBucket[]>;
          };
          setQuestions(j.questions ?? []);
          setQuestionsTotal(j.total ?? 0);
          setQuestionYears(j.years ?? []);
          setSubjectYearBreakdown(j.subjectYearBreakdown ?? {});
        }
        if (rFlags.ok) {
          const j = (await rFlags.json()) as { flags: StoredQuestionFlag[] };
          setFlags(j.flags ?? []);
        }
        if (rReports.ok) {
          const j = (await rReports.json()) as { reports: StoredSupportReport[] };
          setSupportReports(j.reports ?? []);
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
  }, [reloadTick, qSubject, qYear, qStatus, qSearch, studentSearch, studentStatus]);

  const questionsByYear = useMemo(() => {
    const map = new Map<number, AdminQuestionItem[]>();
    for (const q of questions) {
      const list = map.get(q.year) ?? [];
      list.push(q);
      map.set(q.year, list);
    }
    return [...map.entries()].sort((a, b) => b[0] - a[0]);
  }, [questions]);

  const handleRunCsvImport = async (dryRun: boolean) => {
    if (!csvText.trim()) {
      setError("Upload a CSV file or paste CSV content first.");
      return;
    }
    setCsvLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/questions/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText, dryRun }),
      });
      const raw = await res.text();
      const json = (raw ? JSON.parse(raw) : {}) as {
        report?: CsvImportReport;
        error?: string;
      };
      if (!res.ok || !json.report) {
        setError(json.error ?? `CSV import failed (HTTP ${res.status}).`);
        return;
      }
      setCsvReport(json.report);
      if (!dryRun) {
        setNotice(
          `CSV import complete: ${json.report.inserted} inserted, ${json.report.updated} updated across ${Object.keys(json.report.byYear).length} year(s).`
        );
        refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV import failed.");
    } finally {
      setCsvLoading(false);
    }
  };

  const handleRunJsonImport = async (dryRun: boolean) => {
    if (!jsonText.trim()) {
      setError("Upload a .json / .jsonl file or paste JSON content first.");
      return;
    }
    setCsvLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/questions/import-json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonText,
          defaultSubject: jsonDefaultSubject,
          skipNovels: jsonSkipNovels,
          dryRun,
        }),
      });
      const raw = await res.text();
      const json = (raw ? JSON.parse(raw) : {}) as {
        report?: JsonImportReport;
        error?: string;
      };
      if (!res.ok || !json.report) {
        setError(json.error ?? `JSON import failed (HTTP ${res.status}).`);
        return;
      }
      setJsonReport(json.report);
      if (!dryRun) {
        setNotice(
          `JSON import complete: ${json.report.inserted} inserted, ${json.report.updated} updated across ${Object.keys(json.report.byYear).length} year(s).`
        );
        refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "JSON import failed.");
    } finally {
      setCsvLoading(false);
    }
  };

  const handleDrainQueue = async () => {
    setDrainingQueue(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource: "drain_queue" }),
      });
      const json = (await res.json()) as {
        result?: { processed: number; failed: number };
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? "Failed to drain submission queue.");
        return;
      }
      setNotice(
        `Submission queue drained: ${json.result?.processed ?? 0} graded, ${json.result?.failed ?? 0} failed.`
      );
      refresh();
    } finally {
      setDrainingQueue(false);
    }
  };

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
        {
          id: "user_reports",
          label: "User Reports",
          badge:
            openFlagsCount +
            supportReports.filter((r) => r.status === "open").length,
        },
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
  const handleUpdateSupportReport = async (
    report: StoredSupportReport,
    status: "resolved" | "dismissed"
  ) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: report.id, status }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setError(j.error ?? "Failed to update support report.");
        return;
      }
      setNotice(`Student query "${report.subject}" marked as ${status}.`);
      setReloadTick((t) => t + 1);
    } catch {
      setError("Network error while updating support report.");
    }
  };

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

  const isDark = adminTheme === "dark";

  return (
    <div
      data-admin-theme={adminTheme}
      className={`admin-console font-sans min-h-dvh flex flex-col transition-colors duration-200 ${
        isDark
          ? "bg-[#090b0f] text-zinc-100 [&_input]:bg-[#090b0f] [&_input]:text-zinc-100 [&_input]:border-white/10 [&_select]:bg-[#090b0f] [&_select]:text-zinc-100 [&_select]:border-white/10 [&_textarea]:bg-[#090b0f] [&_textarea]:text-zinc-100 [&_textarea]:border-white/10"
          : "bg-[#f8fafc] text-slate-900"
      }`}
    >
      {/* Top Global Bar — OpenRouter-inspired Console Header */}
      <header
        className={`sticky top-0 z-30 h-14 px-4 sm:px-6 border-b flex items-center justify-between gap-3 backdrop-blur-md ${
          isDark
            ? "bg-[#090b0f]/95 border-white/[0.08]"
            : "bg-white/95 border-slate-200"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Link href="/devmod" className="inline-flex items-center gap-2 shrink-0">
            <span className="w-6 h-6 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-white text-[11px] font-bold flex items-center justify-center admin-keep-white">
              {(admin.fullName || "A").charAt(0).toUpperCase()}
            </span>
            <span className="text-xs sm:text-sm font-semibold truncate">
              {admin.fullName.split(" ")[0]}
            </span>
          </Link>
          <span className="text-zinc-500 text-xs">/</span>
          <div className="inline-flex items-center gap-1.5 min-w-0">
            <ScrimmLogoMark size="sm" />
            <span className="text-xs sm:text-sm font-bold tracking-tight truncate">
              Scrimm Admin
            </span>
            <span
              className={`hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                isDark
                  ? "bg-white/[0.06] text-zinc-300"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {ADMIN_ROLE_LABELS[admin.adminRole ?? "super_admin"]}
            </span>
          </div>
        </div>

        {/* Quick Search Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (quickSearch.trim()) {
              setQSearch(quickSearch.trim());
              setActiveModule("questions");
            }
          }}
          className="hidden md:flex items-center flex-1 max-w-sm mx-2"
        >
          <div
            className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs ${
              isDark
                ? "bg-[#0f131a] border-white/[0.08] text-zinc-400"
                : "bg-slate-50 border-slate-200 text-slate-500"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="w-3.5 h-3.5 shrink-0"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input
              type="text"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder="Search questions..."
              className="!bg-transparent !border-0 outline-none flex-1 min-w-0 text-xs placeholder:text-zinc-500"
            />
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                isDark
                  ? "bg-white/[0.06] text-zinc-400"
                  : "bg-slate-200/80 text-slate-500"
              }`}
            >
              ↵
            </span>
          </div>
        </form>

        {/* Right Utility Actions + Theme Switch */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="hidden xl:flex items-center gap-4 text-xs font-medium mr-1">
            <button
              type="button"
              onClick={() => setActiveModule("questions")}
              className={`cursor-pointer transition-colors ${
                activeModule === "questions"
                  ? isDark
                    ? "text-white font-semibold"
                    : "text-slate-900 font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Questions
            </button>
            <button
              type="button"
              onClick={() => setActiveModule("ranked_exams")}
              className={`cursor-pointer transition-colors ${
                activeModule === "ranked_exams"
                  ? isDark
                    ? "text-white font-semibold"
                    : "text-slate-900 font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Rankings
            </button>
            <button
              type="button"
              onClick={() => setActiveModule("user_reports")}
              className={`cursor-pointer transition-colors ${
                activeModule === "user_reports"
                  ? isDark
                    ? "text-white font-semibold"
                    : "text-slate-900 font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Reports
            </button>
            <button
              type="button"
              onClick={() => setActiveModule("audit_logs")}
              className={`cursor-pointer transition-colors ${
                activeModule === "audit_logs"
                  ? isDark
                    ? "text-white font-semibold"
                    : "text-slate-900 font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Logs
            </button>
          </div>

          {/* Theme Switch Toggle */}
          <button
            type="button"
            onClick={toggleAdminTheme}
            aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
            title={`Switch to ${isDark ? "light" : "dark"} mode`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              isDark
                ? "bg-[#0f131a] border-white/[0.1] text-zinc-200 hover:bg-white/[0.06]"
                : "bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/70"
            }`}
          >
            {isDark ? (
              <>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="w-3.5 h-3.5 text-[#b8f120]"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
                </svg>
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="w-3.5 h-3.5 text-slate-700"
                  aria-hidden="true"
                >
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={async () => {
              await fetch("/api/admin/auth/logout", { method: "POST" });
              router.push("/devmod/login");
              router.refresh();
            }}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              isDark
                ? "border-white/[0.1] bg-[#0f131a] hover:bg-white/[0.06] text-zinc-200"
                : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
            }`}
          >
            Sign out
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Slim OpenRouter-style Left Sidebar */}
        <aside
          className={`w-full lg:w-60 border-b lg:border-b-0 lg:border-r p-3 sm:p-4 flex flex-col justify-between gap-4 shrink-0 lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] lg:overflow-y-auto ${
            isDark
              ? "bg-[#090b0f] border-white/[0.08]"
              : "bg-white border-slate-200"
          }`}
        >
          <div className="space-y-4">
            <Link
              href="/"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                isDark
                  ? "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
                  : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              <span aria-hidden="true">←</span>
              <span>Student App</span>
            </Link>

            <nav className="space-y-2">
              {navGroups.map((group, gi) => {
                const groupKey = group.heading ?? `top-${gi}`;
                const hasActiveChild = group.items.some(
                  (i) => i.id === activeModule
                );
                const isExpanded =
                  !group.heading ||
                  (openGroups[groupKey] ?? hasActiveChild);

                return (
                  <div key={groupKey} className="space-y-0.5">
                    {group.heading ? (
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setOpenGroups((prev) => ({
                            ...prev,
                            [groupKey]: !(prev[groupKey] ?? hasActiveChild),
                          }))
                        }
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold tracking-wide transition-colors cursor-pointer ${
                          isDark
                            ? "text-zinc-500 hover:text-zinc-200"
                            : "text-slate-400 hover:text-slate-700"
                        }`}
                      >
                        <span>{group.heading}</span>
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          className={`w-3 h-3 shrink-0 transition-transform ${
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
                    ) : (
                      <div
                        className={`px-2.5 pt-1 pb-1 text-[11px] font-semibold ${
                          isDark ? "text-zinc-500" : "text-slate-400"
                        }`}
                      >
                        Workspace
                      </div>
                    )}

                    {isExpanded && (
                      <div className="flex lg:flex-col gap-0.5 overflow-x-auto pb-1 lg:pb-0">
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
                              className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                                active
                                  ? isDark
                                    ? "bg-[#b8f120]/12 text-[#b8f120] font-semibold"
                                    : "bg-lime-100 text-lime-950 font-semibold"
                                  : isDark
                                    ? "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              }`}
                            >
                              <span>{item.label}</span>
                              {item.badge !== undefined && item.badge > 0 && (
                                <span
                                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                                    active
                                      ? isDark
                                        ? "bg-[#b8f120]/20 text-[#b8f120]"
                                        : "bg-lime-200 text-lime-950"
                                      : isDark
                                        ? "bg-white/[0.06] text-zinc-300"
                                        : "bg-slate-100 text-slate-600"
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

          <div
            className={`hidden lg:block rounded-xl border p-3 text-xs space-y-1.5 ${
              isDark
                ? "bg-[#0d1016] border-white/[0.08]"
                : "bg-slate-50 border-slate-200"
            }`}
          >
            <div className="font-semibold truncate">{admin.fullName}</div>
            <div className="text-[11px] text-zinc-500 truncate">
              {admin.email}
            </div>
          </div>
        </aside>

        {/* Main Control Room Area */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                  {currentModuleLabel}
                </h1>
                <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                  Scrimm Educational Central Control Room — Content, Exam Operations &amp; Platform Administration.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${
                    isDark
                      ? "bg-[#0d1016] border-white/[0.08] text-zinc-300"
                      : "bg-white border-slate-200 text-slate-600"
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#b8f120]" />
                  GMT+1 (WAT)
                </span>
                <button
                  type="button"
                  onClick={refresh}
                  className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                    isDark
                      ? "border-white/[0.1] bg-[#0d1016] hover:bg-white/[0.05] text-zinc-100"
                      : "border-slate-200 bg-white hover:bg-slate-50 text-slate-800"
                  }`}
                >
                  Refresh
                </button>
              </div>
            </div>

            {/* Horizontal Underline Tab Strip */}
            <div
              className={`flex items-center gap-5 border-b overflow-x-auto ${
                isDark ? "border-white/[0.08]" : "border-slate-200"
              }`}
            >
              {(
                [
                  { id: "overview", label: "Overview" },
                  { id: "questions", label: "Question Bank" },
                  { id: "ranked_exams", label: "Ranked Exams" },
                  { id: "attempt_monitoring", label: "Live Monitoring" },
                  { id: "audit_logs", label: "Audit Logs" },
                ] as Array<{ id: AdminModule; label: string }>
              ).map((tab) => {
                const isTabActive = activeModule === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveModule(tab.id)}
                    className={`pb-2.5 text-xs sm:text-sm font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                      isTabActive
                        ? isDark
                          ? "border-[#b8f120] text-[#b8f120] font-semibold"
                          : "border-lime-600 text-lime-900 font-semibold"
                        : isDark
                          ? "border-transparent text-zinc-400 hover:text-zinc-200"
                          : "border-transparent text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {notice && (
            <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 px-4 py-3 text-xs sm:text-sm font-medium">
              {notice}
            </div>
          )}
          {error && (
            <div className="rounded-xl bg-red-950/60 border border-red-500/40 px-4 py-3 text-xs sm:text-sm text-red-200 font-semibold">
              {error}
            </div>
          )}

          {/* 1. OVERVIEW — OpenRouter-style Hero Action Card + 5-Column Stat Row + Explorer Panels */}
          {activeModule === "overview" && (
            <div className="space-y-5">
              {/* Centered Hero Action Card */}
              <section
                className={`rounded-xl border px-6 py-8 sm:py-10 text-center space-y-4 ${
                  isDark
                    ? "bg-[#0d1016] border-white/[0.08]"
                    : "bg-white border-slate-200 shadow-2xs"
                }`}
              >
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>
                    {activeSessionsCount}{" "}
                    {activeSessionsCount === 1 ? "candidate" : "candidates"}{" "}
                    currently testing
                  </span>
                </div>
                <div className="space-y-1.5 max-w-lg mx-auto">
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                    Manage examinations &amp; question banks
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-400">
                    Launch scheduled live ranked exams, upload verified JAMB question sets, or monitor live CBT sittings in real time.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveModule("ranked_exams")}
                    className="px-4 py-2 rounded-lg bg-[#b8f120] hover:bg-[#c8f742] text-[#090b0f] text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                  >
                    Create Ranked Exam
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModule("questions");
                      setCsvModalOpen(true);
                    }}
                    className={`px-4 py-2 rounded-lg border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                      isDark
                        ? "border-white/[0.1] bg-[#141923] hover:bg-white/[0.08] text-zinc-100"
                        : "border-slate-200 bg-slate-100 hover:bg-slate-200/70 text-slate-900"
                    }`}
                  >
                    Import Questions
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveModule("audit_logs")}
                    className={`text-xs sm:text-sm font-medium underline underline-offset-4 cursor-pointer ${
                      isDark
                        ? "text-zinc-300 hover:text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    View audit logs
                  </button>
                </div>
              </section>

              {/* 5-Column KPI Stat Strip (OpenRouter style) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {[
                  {
                    label: "Registered students",
                    value: (
                      platform?.metrics.registeredStudents ?? students.length
                    ).toLocaleString(),
                    caption: "Active accounts",
                    target: "students" as AdminModule,
                  },
                  {
                    label: "Question bank",
                    value: questionsTotal.toLocaleString(),
                    caption: `${questionYears.length || 0} exam years`,
                    target: "questions" as AdminModule,
                  },
                  {
                    label: "Ranked exams",
                    value: rankedExams.length.toLocaleString(),
                    caption: "Scheduled & live",
                    target: "ranked_exams" as AdminModule,
                  },
                  {
                    label: "Active sessions",
                    value: activeSessionsCount.toLocaleString(),
                    caption: "Live right now",
                    target: "attempt_monitoring" as AdminModule,
                  },
                  {
                    label: "Completed attempts",
                    value: (
                      platform?.metrics.completedAttempts ?? 0
                    ).toLocaleString(),
                    caption:
                      platform?.metrics.avgPercentage !== undefined
                        ? `Avg ${platform.metrics.avgPercentage}%`
                        : "All sittings",
                    target: "analytics" as AdminModule,
                  },
                ].map((stat) => (
                  <button
                    key={stat.label}
                    type="button"
                    onClick={() => setActiveModule(stat.target)}
                    className={`text-left rounded-xl border p-4 transition-colors cursor-pointer space-y-2.5 ${
                      isDark
                        ? "bg-[#0d1016] border-white/[0.08] hover:border-white/20"
                        : "bg-white border-slate-200 hover:border-slate-300 shadow-2xs"
                    }`}
                  >
                    <div className="text-xs font-medium text-zinc-400 truncate">
                      {stat.label}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xl sm:text-2xl font-bold tabular-nums tracking-tight">
                        {stat.value}
                      </span>
                      <span
                        className={`h-px flex-1 max-w-[44px] ${
                          isDark ? "bg-white/15" : "bg-slate-200"
                        }`}
                      />
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      — {stat.caption}
                    </div>
                  </button>
                ))}
              </div>

              {/* 2-Column Bottom Explorer Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div
                  className={`rounded-xl border p-5 space-y-3 ${
                    isDark
                      ? "bg-[#0d1016] border-white/[0.08]"
                      : "bg-white border-slate-200 shadow-2xs"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold">System Alerts &amp; AI</h2>
                    <button
                      type="button"
                      onClick={() => setActiveModule("user_reports")}
                      className="text-xs font-medium text-zinc-400 hover:text-zinc-200 underline underline-offset-4 cursor-pointer"
                    >
                      Explore ›
                    </button>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div
                      className={`rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                        isDark
                          ? "bg-[#090b0f] border-white/[0.06]"
                          : "bg-slate-50 border-slate-200"
                      }`}
                    >
                      <span className="font-medium">
                        {openFlagsCount} open AI disagreement{" "}
                        {openFlagsCount === 1 ? "flag" : "flags"} awaiting review
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveModule("user_reports")}
                        className="font-semibold text-amber-400 hover:underline cursor-pointer shrink-0"
                      >
                        Review →
                      </button>
                    </div>
                    <div
                      className={`rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                        isDark
                          ? "bg-[#090b0f] border-white/[0.06]"
                          : "bg-slate-50 border-slate-200"
                      }`}
                    >
                      <span className="font-medium">
                        AI Engine: {platform?.aiStatus.model ?? "loading"} (
                        {platform?.aiStatus.configured
                          ? "Live API configured"
                          : "Local preview"}
                        )
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveModule("ai_config")}
                        className="font-semibold text-[#b8f120] hover:underline cursor-pointer shrink-0"
                      >
                        Configure →
                      </button>
                    </div>
                  </div>
                </div>

                <div
                  className={`rounded-xl border p-5 space-y-3 ${
                    isDark
                      ? "bg-[#0d1016] border-white/[0.08]"
                      : "bg-white border-slate-200 shadow-2xs"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold">Recent Audit Trail</h2>
                    <button
                      type="button"
                      onClick={() => setActiveModule("audit_logs")}
                      className="text-xs font-medium text-zinc-400 hover:text-zinc-200 underline underline-offset-4 cursor-pointer"
                    >
                      Explore ›
                    </button>
                  </div>
                  {auditLogs.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      No administrative actions recorded yet.
                    </p>
                  ) : (
                    <div
                      className={`divide-y ${
                        isDark ? "divide-white/[0.06]" : "divide-slate-200"
                      }`}
                    >
                      {auditLogs.slice(0, 5).map((log) => (
                        <div
                          key={log.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="truncate">
                            <strong
                              className={
                                isDark ? "text-[#b8f120]" : "text-lime-700"
                              }
                            >
                              {log.action}
                            </strong>{" "}
                            — {log.reason}
                          </span>
                          <span className="text-[11px] text-zinc-500 shrink-0">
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

        {/* 2. SUBJECTS — Card Grid by Subject -> Years Drilldown */}
        {activeModule === "subjects" &&
          (() => {
            const allSubjects = platform?.subjects ?? [];
            const selectedSubject = selectedSubjectId
              ? allSubjects.find((s) => s.id === selectedSubjectId) ?? null
              : null;

            const getSubjectBuckets = (subjectName: string): SubjectYearBucket[] => {
              const direct = subjectYearBreakdown[subjectName];
              if (direct) return direct;
              const lower = subjectName.trim().toLowerCase();
              for (const [k, v] of Object.entries(subjectYearBreakdown)) {
                if (k.trim().toLowerCase() === lower) return v;
              }
              return [];
            };

            const renderSubjectIcon = (name: string) => {
              const n = name.toLowerCase();
              const cls = "w-5 h-5";
              if (n.includes("math")) {
                return (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={cls} aria-hidden="true">
                    <path d="M4 7h6M7 4v6M14 7h6M14 17h6M4 17l5-5m0 5-5-5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                );
              }
              if (n.includes("chem")) {
                return (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={cls} aria-hidden="true">
                    <path d="M9 3h6M10 3v5.5L5.5 17a3 3 0 0 0 2.6 4.5h7.8a3 3 0 0 0 2.6-4.5L14 8.5V3" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M7.5 14.5h9" strokeLinecap="round" />
                  </svg>
                );
              }
              if (n.includes("physic")) {
                return (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={cls} aria-hidden="true">
                    <circle cx="12" cy="12" r="2" />
                    <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(30 12 12)" />
                    <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-30 12 12)" />
                  </svg>
                );
              }
              if (n.includes("bio") || n.includes("agric")) {
                return (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={cls} aria-hidden="true">
                    <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                );
              }
              if (n.includes("english") || n.includes("lit") || n.includes("french")) {
                return (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={cls} aria-hidden="true">
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                );
              }
              if (n.includes("econ") || n.includes("comm") || n.includes("account")) {
                return (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={cls} aria-hidden="true">
                    <path d="M21.21 15.89A10 10 0 1 1 8 2.83" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M22 12A10 10 0 0 0 12 2v10z" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                );
              }
              if (n.includes("gov") || n.includes("hist")) {
                return (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={cls} aria-hidden="true">
                    <path d="M12 3v18M5 8h14M3 14l2-6 2 6a2.5 2.5 0 0 1-4 0Zm14 0 2-6 2 6a2.5 2.5 0 0 1-4 0ZM8 21h8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                );
              }
              return (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={cls} aria-hidden="true">
                  <rect x="3" y="4" width="18" height="14" rx="2" />
                  <path d="M8 21h8M12 18v3" strokeLinecap="round" />
                </svg>
              );
            };

            if (selectedSubject) {
              const buckets = getSubjectBuckets(selectedSubject.name);
              const totalSubjQuestions = buckets.reduce((acc, b) => acc + b.total, 0);

              return (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedSubjectId(null)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        isDark
                          ? "border-white/[0.1] bg-[#0d1016] hover:bg-white/[0.06] text-zinc-200"
                          : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      <span aria-hidden="true">←</span>
                      <span>Back to Subjects</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      {can("manage_questions") && (
                        <button
                          type="button"
                          onClick={() => {
                            setQSubject(selectedSubject.name);
                            setQYear("all");
                            setActiveModule("questions");
                            setImportMode("json");
                            setCsvModalOpen(true);
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-[#b8f120] hover:bg-[#c8f742] text-[#090b0f] text-xs font-bold cursor-pointer"
                        >
                          + Import Year (JSON/CSV)
                        </button>
                      )}
                      {can("manage_subjects") && !selectedSubject.isCompulsory && (
                        <button
                          type="button"
                          onClick={() => void handleToggleSubjectArchive(selectedSubject)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                            isDark
                              ? "border-white/[0.1] bg-[#0d1016] hover:bg-white/[0.06] text-zinc-200"
                              : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                          }`}
                        >
                          {selectedSubject.isArchived ? "Restore Subject" : "Archive Subject"}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Subject Summary Header */}
                  <div
                    className={`rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
                      isDark
                        ? "bg-[#0d1016] border-white/[0.08]"
                        : "bg-white border-slate-200 shadow-2xs"
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                          isDark
                            ? "bg-emerald-500/15 text-[#b8f120]"
                            : "bg-emerald-50 text-emerald-600"
                        }`}
                      >
                        {renderSubjectIcon(selectedSubject.name)}
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-base sm:text-lg font-bold">
                            {selectedSubject.name}
                          </h2>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              isDark
                                ? "bg-white/[0.06] text-zinc-300"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {selectedSubject.code}
                          </span>
                          <span className="text-xs text-zinc-400 capitalize">
                            · {selectedSubject.field}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400">
                          {buckets.length}{" "}
                          {buckets.length === 1 ? "exam year" : "exam years"} ·{" "}
                          {totalSubjQuestions.toLocaleString()} total questions
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setQSubject(selectedSubject.name);
                        setQYear("all");
                        setActiveModule("questions");
                      }}
                      className={`px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                        isDark
                          ? "border-white/[0.1] bg-[#141923] hover:bg-white/[0.08] text-zinc-100"
                          : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800"
                      }`}
                    >
                      View All {selectedSubject.name} Questions →
                    </button>
                  </div>

                  {/* Organized Years Inside This Subject */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Exam Years ({buckets.length})
                    </h3>

                    {buckets.length === 0 ? (
                      <div
                        className={`rounded-xl border p-8 text-center space-y-3 ${
                          isDark
                            ? "bg-[#0d1016] border-white/[0.08]"
                            : "bg-white border-slate-200"
                        }`}
                      >
                        <p className="text-sm font-semibold">
                          No question years uploaded for {selectedSubject.name} yet.
                        </p>
                        <p className="text-xs text-zinc-400">
                          Import a JSON or CSV question set to organize {selectedSubject.name} by year.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {buckets.map((bucket) => (
                          <div
                            key={bucket.year}
                            className={`rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                              isDark
                                ? "bg-[#0d1016] border-white/[0.08] hover:border-white/20"
                                : "bg-white border-slate-200 hover:border-slate-300 shadow-2xs"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="text-xl font-bold tabular-nums tracking-tight">
                                  {bucket.year}
                                </div>
                                <div className="text-xs text-zinc-400 mt-0.5">
                                  {selectedSubject.name} Past Questions
                                </div>
                              </div>
                              <span
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                  isDark
                                    ? "bg-[#b8f120]/12 text-[#b8f120]"
                                    : "bg-emerald-50 text-emerald-700"
                                }`}
                              >
                                {bucket.total} Qs
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                              <span>{bucket.active} active</span>
                              {bucket.flagged > 0 ? (
                                <span className="text-amber-400 font-semibold">
                                  {bucket.flagged} flagged
                                </span>
                              ) : (
                                <span>0 flagged</span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setQSubject(selectedSubject.name);
                                setQYear(String(bucket.year));
                                setActiveModule("questions");
                              }}
                              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5 admin-keep-white"
                            >
                              <span>Open {bucket.year} Questions</span>
                              <span aria-hidden="true">→</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            const queryLower = subjectSearch.trim().toLowerCase();
            const filteredSubjects = allSubjects
              .filter(
                (s) =>
                  !queryLower ||
                  s.name.toLowerCase().includes(queryLower) ||
                  s.code.toLowerCase().includes(queryLower)
              )
              .sort((a, b) => a.name.localeCompare(b.name));

            const totalPages = Math.max(
              1,
              Math.ceil(filteredSubjects.length / subjectsPerPage)
            );
            const safePage = Math.min(subjectsPage, totalPages);
            const pagedSubjects = filteredSubjects.slice(
              (safePage - 1) * subjectsPerPage,
              safePage * subjectsPerPage
            );

            return (
              <div className="space-y-5">
                {/* Search Subjects Bar */}
                <div
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border ${
                    isDark
                      ? "bg-[#0d1016] border-white/[0.08]"
                      : "bg-white border-slate-200 shadow-2xs"
                  }`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="w-4 h-4 text-zinc-400 shrink-0"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" strokeLinecap="round" />
                  </svg>
                  <input
                    type="text"
                    value={subjectSearch}
                    onChange={(e) => {
                      setSubjectSearch(e.target.value);
                      setSubjectsPage(1);
                    }}
                    placeholder="Search Subjects"
                    className="!bg-transparent !border-0 outline-none flex-1 text-xs sm:text-sm"
                  />
                </div>

                {/* Controls Row: Heading + Show Entries + Add Subject */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <h2 className="text-sm sm:text-base font-bold">
                      Subjects ({filteredSubjects.length})
                    </h2>
                    {can("manage_subjects") && (
                      <button
                        type="button"
                        onClick={() => setAddSubjectOpen((v) => !v)}
                        className="px-3 py-1.5 rounded-lg bg-[#b8f120] hover:bg-[#c8f742] text-[#090b0f] text-xs font-bold cursor-pointer"
                      >
                        {addSubjectOpen ? "Close" : "+ Add Subject"}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <span>Show</span>
                    <select
                      value={subjectsPerPage}
                      onChange={(e) => {
                        setSubjectsPerPage(Number(e.target.value));
                        setSubjectsPage(1);
                      }}
                      className="rounded-lg border px-2 py-1 text-xs"
                    >
                      <option value={8}>8</option>
                      <option value={12}>12</option>
                      <option value={24}>24</option>
                    </select>
                    <span>entries</span>
                  </div>
                </div>

                {/* Collapsible Add New Subject Form */}
                {can("manage_subjects") && addSubjectOpen && (
                  <form
                    onSubmit={handleCreateSubject}
                    className={`rounded-xl border p-5 space-y-3 ${
                      isDark
                        ? "bg-[#0d1016] border-white/[0.08]"
                        : "bg-white border-slate-200 shadow-2xs"
                    }`}
                  >
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Add New Subject
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <input
                        type="text"
                        required
                        value={newSubjName}
                        onChange={(e) => setNewSubjName(e.target.value)}
                        placeholder="Subject name (e.g. Economics)"
                        className="rounded-lg border px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={newSubjCode}
                        onChange={(e) => setNewSubjCode(e.target.value)}
                        placeholder="Code (e.g. ECO)"
                        className="rounded-lg border px-3 py-2 text-xs"
                      />
                      <select
                        value={newSubjField}
                        onChange={(e) =>
                          setNewSubjField(e.target.value as StoredSubject["field"])
                        }
                        className="rounded-lg border px-3 py-2 text-xs"
                      >
                        <option value="all">All Fields</option>
                        <option value="science">Science</option>
                        <option value="arts">Arts</option>
                        <option value="commercial">Commercial</option>
                      </select>
                      <button
                        type="submit"
                        className="rounded-lg bg-[#b8f120] hover:bg-[#c8f742] text-[#090b0f] text-xs font-bold px-4 py-2 cursor-pointer"
                      >
                        Create Subject
                      </button>
                    </div>
                    <input
                      type="text"
                      value={newSubjDesc}
                      onChange={(e) => setNewSubjDesc(e.target.value)}
                      placeholder="Short syllabus description (optional)"
                      className="w-full rounded-lg border px-3 py-2 text-xs"
                    />
                  </form>
                )}

                {/* 4-Column Subject Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {pagedSubjects.map((s) => {
                    const buckets = getSubjectBuckets(s.name);
                    const totalQ = buckets.reduce((acc, b) => acc + b.total, 0);
                    return (
                      <div
                        key={s.id}
                        className={`rounded-xl border p-5 flex flex-col items-center text-center gap-3.5 transition-all ${
                          isDark
                            ? "bg-[#0d1016] border-white/[0.08] hover:border-white/20"
                            : "bg-white border-slate-200 hover:border-slate-300 shadow-2xs"
                        } ${s.isArchived ? "opacity-60" : ""}`}
                      >
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center ${
                            isDark
                              ? "bg-emerald-500/12 text-emerald-400"
                              : "bg-emerald-50 text-emerald-600"
                          }`}
                        >
                          {renderSubjectIcon(s.name)}
                        </div>

                        <div className="space-y-1 min-w-0 w-full">
                          <div className="text-sm font-bold truncate">
                            {s.name}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {buckets.length}{" "}
                            {buckets.length === 1 ? "year" : "years"} ·{" "}
                            {totalQ.toLocaleString()} Qs
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedSubjectId(s.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition-colors admin-keep-white"
                        >
                          <span>View details</span>
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          >
                            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Pagination Bar */}
                {totalPages > 1 && (
                  <div
                    className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-2 ${
                      isDark
                        ? "bg-[#0d1016] border-white/[0.08]"
                        : "bg-white border-slate-200"
                    }`}
                  >
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setSubjectsPage((p) => Math.max(1, p - 1))}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed ${
                        isDark
                          ? "border-white/[0.1] text-emerald-400 hover:bg-white/[0.05]"
                          : "border-slate-200 text-emerald-700 hover:bg-slate-50"
                      }`}
                    >
                      ← Previous
                    </button>

                    <div className="flex items-center gap-1">
                      {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(
                        (pageNum) => (
                          <button
                            key={pageNum}
                            type="button"
                            onClick={() => setSubjectsPage(pageNum)}
                            className={`w-7 h-7 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                              pageNum === safePage
                                ? isDark
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : "bg-emerald-50 text-emerald-700"
                                : "text-zinc-400 hover:text-zinc-200"
                            }`}
                          >
                            {pageNum}
                          </button>
                        )
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setSubjectsPage((p) => Math.min(totalPages, p + 1))
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed ${
                        isDark
                          ? "border-white/[0.1] text-emerald-400 hover:bg-white/[0.05]"
                          : "border-slate-200 text-emerald-700 hover:bg-slate-50"
                      }`}
                    >
                      Next →
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

        {/* 3. QUESTION BANK */}
        {activeModule === "questions" && (
          <div className="space-y-4">
            <div className="bg-[#111827] border border-slate-700/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={qSubject}
                  onChange={(e) => setQSubject(e.target.value)}
                  className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs"
                >
                  <option value="all">All Subjects</option>
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by year"
                  value={qYear}
                  onChange={(e) => setQYear(e.target.value)}
                  className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs"
                >
                  <option value="all">All Years</option>
                  {questionYears.map((yr) => (
                    <option key={yr} value={String(yr)}>
                      {yr}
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
                  className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs"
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
                  className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs w-56"
                />
                {questionsByYear.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const allOpen = questionsByYear.every(
                        ([yr]) => Boolean(expandedQuestionYears[String(yr)])
                      );
                      if (allOpen) {
                        setExpandedQuestionYears({});
                      } else {
                        const next: Record<string, boolean> = {};
                        for (const [yr] of questionsByYear) {
                          next[String(yr)] = true;
                        }
                        setExpandedQuestionYears(next);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-800/50 hover:bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    {questionsByYear.every(
                      ([yr]) => Boolean(expandedQuestionYears[String(yr)])
                    )
                      ? "Collapse All"
                      : "Expand All"}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportMode("json");
                    setCsvModalOpen(true);
                    setJsonReport(null);
                  }}
                  className="px-4 py-2 rounded-full bg-[#2563eb] hover:bg-[#3b82f6] text-white text-xs font-bold cursor-pointer"
                >
                  Import JSON / JSONL
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportMode("csv");
                    setCsvModalOpen(true);
                    setCsvReport(null);
                  }}
                  className="px-4 py-2 rounded-full border border-[#2563eb]/60 bg-[#1e3a8a]/30 hover:bg-[#1e3a8a]/50 text-[#93c5fd] text-xs font-bold cursor-pointer"
                >
                  Import CSV
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingQuestionOpen(true)}
                  className="px-4 py-2 rounded-full border border-slate-700 bg-[#111827] hover:bg-slate-800 text-xs font-bold text-slate-100 cursor-pointer"
                >
                  + Add Question
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleTriggerImport()}
                  className="px-4 py-2 rounded-full border border-slate-700 bg-[#111827] hover:bg-slate-800 text-xs font-bold text-slate-300 cursor-pointer"
                >
                  {importing ? "Syncing..." : "Sync /data"}
                </button>
              </div>
            </div>

            {questionsByYear.length === 0 ? (
              <div className="bg-[#111827] border border-slate-800 rounded-2xl p-6 text-xs text-slate-400">
                No questions match the selected filters. Use{" "}
                <strong className="text-white">Import CSV</strong> to upload official past questions by year.
              </div>
            ) : (
              <div className="space-y-3">
                {questionsByYear.map(([yr, yearQuestions]) => {
                  const yearKey = String(yr);
                  const isExpanded = Boolean(expandedQuestionYears[yearKey]);
                  const subjectCounts = Array.from(
                    yearQuestions.reduce((acc, q) => {
                      acc.set(q.subject, (acc.get(q.subject) ?? 0) + 1);
                      return acc;
                    }, new Map<string, number>())
                  );

                  return (
                    <div
                      key={yr}
                      className="bg-[#111827] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xs"
                    >
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedQuestionYears((prev) => ({
                            ...prev,
                            [yearKey]: !prev[yearKey],
                          }))
                        }
                        className={`w-full px-4 py-3 bg-[#0f172a] hover:bg-slate-800/70 transition-colors flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer ${
                          isExpanded ? "border-b border-slate-800" : ""
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            className={`w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0 ${
                              isExpanded ? "rotate-180 text-[#60a5fa]" : ""
                            }`}
                            aria-hidden="true"
                          >
                            <path
                              d="m6 9 6 6 6-6"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span className="text-xs sm:text-sm font-extrabold text-white tracking-wide">
                            Year {yr}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {subjectCounts.map(([subj, count]) => (
                              <span
                                key={subj}
                                className="px-2 py-0.5 rounded-full bg-slate-800/90 border border-slate-700/80 text-[10px] font-semibold text-slate-300"
                              >
                                {subj} · {count}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-[#60a5fa] text-[10px] font-bold">
                            {yearQuestions.length}{" "}
                            {yearQuestions.length === 1
                              ? "question"
                              : "questions"}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-400">
                            {isExpanded ? "Hide" : "Show"}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="divide-y divide-slate-800">
                          {yearQuestions.map((q) => (
                            <div
                              key={q.sourceHash}
                              className="p-4 flex flex-wrap items-start justify-between gap-4"
                            >
                              <div className="space-y-1 flex-1 min-w-[240px]">
                                <div className="flex items-center gap-2 flex-wrap text-[11px]">
                                  <span className="font-bold text-[#60a5fa]">
                                    {q.subject} {q.year}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold">
                                    Key: {q.correctOption}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                                      q.difficulty === "hard"
                                        ? "bg-red-950/70 text-red-300"
                                        : q.difficulty === "easy"
                                          ? "bg-emerald-950/70 text-emerald-300"
                                          : "bg-slate-800 text-slate-300"
                                    }`}
                                  >
                                    {q.difficulty}
                                  </span>
                                  {q.topic && (
                                    <span className="text-slate-400">
                                      • {q.topic}
                                    </span>
                                  )}
                                  {!q.isActive && (
                                    <span className="px-2 py-0.5 rounded-full bg-red-950/70 text-red-300 font-bold">
                                      Archived
                                    </span>
                                  )}
                                  {q.aiFlagged && (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-950/70 text-amber-300 font-bold">
                                      AI Flagged
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs sm:text-sm text-slate-200 line-clamp-2">
                                  {q.prompt}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setPreviewQuestion(q)}
                                  className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800/50 hover:bg-slate-800 text-[#60a5fa] text-xs font-semibold cursor-pointer"
                                >
                                  Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingQuestion(q)}
                                  className="px-3 py-1.5 rounded-lg border border-slate-700 bg-[#111827] hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleQuestionActive(q)
                                  }
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                    q.isActive
                                      ? "bg-red-950/60 text-red-300 hover:bg-red-950"
                                      : "bg-emerald-950/60 text-emerald-300 hover:bg-emerald-950"
                                  }`}
                                >
                                  {q.isActive ? "Archive" : "Publish"}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 4. PRACTICE EXAMINATIONS CONFIG */}
        {activeModule === "practice_exams" && platform && (
          <div className="bg-[#111827] border border-slate-700/80 rounded-2xl p-5 space-y-4 shadow-2xs max-w-2xl">
            <h2 className="text-sm font-extrabold text-white">
              Practice Examination Defaults
            </h2>
            <div className="space-y-3 text-xs">
              <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-800">
                <div>
                  <div className="font-bold text-white">
                    Enable instant feedback by default
                  </div>
                  <div className="text-slate-400">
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
                <span className="font-bold text-slate-300">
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
                  className="w-40 rounded-xl border border-slate-700 px-3 py-2 text-xs"
                />
              </label>
            </div>
          </div>
        )}

        {/* 5. FULL MOCK EXAMINATIONS CONFIG */}
        {activeModule === "full_mock" && platform && (
          <div className="bg-[#111827] border border-slate-700/80 rounded-2xl p-5 space-y-4 shadow-2xs max-w-2xl">
            <h2 className="text-sm font-extrabold text-white">
              JAMB UTME Full Mock Configuration
            </h2>
            <p className="text-xs text-slate-400">
              Use of English is always compulsory. Each chosen subject is normalized to 100 marks (total 400).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1">
                <span className="font-bold text-slate-300">Duration (minutes)</span>
                <input
                  type="number"
                  defaultValue={platform.config.mockDurationMinutes}
                  onBlur={(e) =>
                    void handleSavePlatformConfig(
                      { mockDurationMinutes: Number(e.target.value) || 120 },
                      "Updated Full Mock duration"
                    )
                  }
                  className="w-full rounded-xl border border-slate-700 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-300">English Questions</span>
                <input
                  type="number"
                  defaultValue={platform.config.mockEnglishCount}
                  onBlur={(e) =>
                    void handleSavePlatformConfig(
                      { mockEnglishCount: Number(e.target.value) || 60 },
                      "Updated Full Mock English count"
                    )
                  }
                  className="w-full rounded-xl border border-slate-700 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-300">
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
                  className="w-full rounded-xl border border-slate-700 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-300">Max Subjects</span>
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
                  className="w-full rounded-xl border border-slate-700 px-3 py-2"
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
              className="bg-[#111827] border border-slate-700/80 rounded-2xl p-5 space-y-4 shadow-2xs"
            >
              <h2 className="text-sm font-extrabold text-white">
                Create Ranked Examination
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">Title</span>
                  <input
                    type="text"
                    required
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="e.g. Week 1 UTME Ranked Mock"
                    className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">Type</span>
                  <select
                    value={examCategory}
                    onChange={(e) => setExamCategory(e.target.value as ExamCategory)}
                    className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
                  >
                    <option value="full_mock">Full Mock (400 marks)</option>
                    <option value="subject">Subject Exam (%)</option>
                  </select>
                </label>
                {examCategory === "subject" && (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-300">
                      Subject
                    </span>
                    <select
                      value={examSubject}
                      onChange={(e) => setExamSubject(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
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
                  <span className="text-xs font-semibold text-slate-300">
                    Duration (min)
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={examDuration}
                    onChange={(e) => setExamDuration(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">
                    Questions
                  </span>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={examQuestionCount}
                    onChange={(e) => setExamQuestionCount(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">
                    Initial Status
                  </span>
                  <select
                    value={examStatus}
                    onChange={(e) =>
                      setExamStatus(e.target.value as RankedExamStatus)
                    }
                    className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
                  >
                    <option value="scheduled">Scheduled (Countdown Active)</option>
                    <option value="open">Open Immediately</option>
                    <option value="draft">Draft</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                <div className="rounded-xl bg-[#0f172a] border border-slate-800 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-[#60a5fa]">
                    Morning Sitting (Africa/Lagos)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="text-[11px] text-slate-400 space-y-1">
                      <span>Opens</span>
                      <input
                        type="datetime-local"
                        value={morningOpen}
                        onChange={(e) => setMorningOpen(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-[#111827] px-2 py-1.5 text-[11px]"
                      />
                    </label>
                    <label className="text-[11px] text-slate-400 space-y-1">
                      <span>Latest Start</span>
                      <input
                        type="datetime-local"
                        value={morningLatest}
                        onChange={(e) => setMorningLatest(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-[#111827] px-2 py-1.5 text-[11px]"
                      />
                    </label>
                    <label className="text-[11px] text-slate-400 space-y-1">
                      <span>Closes</span>
                      <input
                        type="datetime-local"
                        value={morningClose}
                        onChange={(e) => setMorningClose(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-[#111827] px-2 py-1.5 text-[11px]"
                      />
                    </label>
                  </div>
                </div>

                <div className="rounded-xl bg-[#0f172a] border border-slate-800 p-3.5 space-y-2">
                  <label className="flex items-center justify-between text-xs font-bold text-[#60a5fa]">
                    <span>Evening Sitting (Africa/Lagos)</span>
                    <input
                      type="checkbox"
                      checked={includeEvening}
                      onChange={(e) => setIncludeEvening(e.target.checked)}
                    />
                  </label>
                  {includeEvening && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <label className="text-[11px] text-slate-400 space-y-1">
                        <span>Opens</span>
                        <input
                          type="datetime-local"
                          value={eveningOpen}
                          onChange={(e) => setEveningOpen(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-[#111827] px-2 py-1.5 text-[11px]"
                        />
                      </label>
                      <label className="text-[11px] text-slate-400 space-y-1">
                        <span>Latest Start</span>
                        <input
                          type="datetime-local"
                          value={eveningLatest}
                          onChange={(e) => setEveningLatest(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-[#111827] px-2 py-1.5 text-[11px]"
                        />
                      </label>
                      <label className="text-[11px] text-slate-400 space-y-1">
                        <span>Closes</span>
                        <input
                          type="datetime-local"
                          value={eveningClose}
                          onChange={(e) => setEveningClose(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-[#111827] px-2 py-1.5 text-[11px]"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={creatingExam}
                className="px-5 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#3b82f6] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {creatingExam ? "Creating..." : "Schedule & Publish Ranked Exam"}
              </button>
            </form>

            <div className="bg-[#111827] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-slate-800">
              {rankedExams.length === 0 ? (
                <div className="p-6 text-xs text-slate-400">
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
                        <span className="font-bold text-sm text-white">
                          {exam.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[#60a5fa] text-[10px] font-bold uppercase">
                          {exam.status}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {exam.totalQuestions} Qs • {exam.durationMinutes} min
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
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
                              ? "bg-[#2563eb] text-white cursor-default"
                              : "border border-slate-700 bg-[#111827] hover:bg-slate-800 text-slate-300"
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
          <div className="bg-[#111827] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-slate-800">
            <div className="p-4 flex items-center justify-between">
              <div className="text-sm font-extrabold text-white">
                Morning &amp; Evening Sitting Schedule (Africa/Lagos)
              </div>
              <button
                type="button"
                onClick={() => setActiveModule("ranked_exams")}
                className="px-4 py-1.5 rounded-full bg-[#2563eb] text-white text-xs font-bold cursor-pointer"
              >
                + Schedule New Exam
              </button>
            </div>
            {rankedExams.length === 0 ? (
              <div className="p-6 text-xs text-slate-400">
                No sittings scheduled yet.
              </div>
            ) : (
              rankedExams.map((exam) => (
                <div key={exam.id} className="p-4 space-y-2">
                  <div className="font-bold text-sm text-white">
                    {exam.title}{" "}
                    <span className="text-[11px] font-semibold text-[#60a5fa] uppercase ml-1">
                      ({exam.status})
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {exam.windows.map((w) => (
                      <div
                        key={w.id}
                        className="rounded-xl bg-[#0f172a] border border-slate-800 p-3 text-xs space-y-0.5"
                      >
                        <div className="font-bold text-[#60a5fa] capitalize">
                          {w.sitting} Sitting
                        </div>
                        <div className="text-slate-300">
                          Opens: {formatLagosDateTime(w.opensAt)} WAT
                        </div>
                        <div className="text-slate-400">
                          Latest start: {formatLagosDateTime(w.latestStartAt)} WAT
                        </div>
                        <div className="text-slate-400">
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
            <div className="rounded-xl bg-slate-800 border border-slate-700 px-4 py-3 text-xs text-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span>
                Leaderboards are derived directly from immutable server-graded attempts. To remove a suspicious entry, invalidate the attempt in Attempt Monitoring.
              </span>
              <button
                type="button"
                onClick={() => setActiveModule("attempt_monitoring")}
                className="font-bold text-[#60a5fa] hover:underline cursor-pointer"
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
            {/* Ranked Submission Queue Monitor */}
            {platform?.queueStats && (
              <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#60a5fa]">
                    Ranked Exam Submission Queue (Server Preservation)
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                    <span>
                      Queued:{" "}
                      <strong className="text-white">
                        {platform.queueStats.queued}
                      </strong>
                    </span>
                    <span>
                      Processing:{" "}
                      <strong className="text-white">
                        {platform.queueStats.processing}
                      </strong>
                    </span>
                    <span>
                      Completed:{" "}
                      <strong className="text-emerald-400">
                        {platform.queueStats.completed}
                      </strong>
                    </span>
                    <span>
                      Failed:{" "}
                      <strong className="text-red-400">
                        {platform.queueStats.failed}
                      </strong>
                    </span>
                    <span className="text-slate-400">
                      (Max concurrency: {platform.queueStats.concurrencyLimit})
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={drainingQueue}
                  onClick={() => void handleDrainQueue()}
                  className="px-4 py-1.5 rounded-full bg-[#2563eb] hover:bg-[#3b82f6] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {drainingQueue ? "Draining..." : "Drain Queue Now"}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-full bg-[#111827] border border-slate-700 p-1">
                {(["all", "in_progress", "submitted", "invalidated"] as const).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setAttemptFilter(st)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize cursor-pointer ${
                        attemptFilter === st
                          ? "bg-[#2563eb] text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {st.replace("_", " ")}
                    </button>
                  )
                )}
              </div>
              <span className="text-xs text-slate-400">
                Admins can inspect &amp; invalidate with a mandatory reason; student answers &amp; scores cannot be manually edited.
              </span>
            </div>

            <div className="bg-[#111827] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xs">
              {filteredAttempts.length === 0 ? (
                <div className="p-6 text-xs text-slate-400">
                  No examination sessions match this filter.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#0f172a] border-b border-slate-800 text-slate-400">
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
                    <tbody className="divide-y divide-slate-800">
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
                              <div className="font-bold text-white">
                                {a.userDisplayName}
                              </div>
                              <div className="text-[11px] text-slate-500">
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
                            <td className="px-4 py-3 text-slate-400">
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
                                      : "bg-slate-800 text-[#60a5fa]"
                                }`}
                              >
                                {a.status === "in_progress" ? "Active" : a.status}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              {a.invalidation ? (
                                <span className="text-[11px] text-red-400">
                                  {a.invalidation.reason}
                                </span>
                              ) : a.flaggedReason ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-950/80 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                                  {a.flaggedReason}
                                </span>
                              ) : (a.tabSwitchCount ?? 0) > 0 ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-950/60 border border-amber-500/30 text-amber-300 text-[10px] font-semibold">
                                  {a.tabSwitchCount} tab switch
                                  {a.tabSwitchCount === 1 ? "" : "es"}
                                </span>
                              ) : suspiciousFast ? (
                                <span className="px-2 py-0.5 rounded-full bg-neutral-900 text-white text-[10px] font-bold">
                                  Fast High Score
                                </span>
                              ) : (
                                <span className="text-slate-500">Normal</span>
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
            <div className="bg-[#111827] border border-slate-700/80 rounded-2xl p-4 flex flex-wrap items-center gap-3">
              <input
                type="search"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search by name, display name, or email..."
                className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs w-72"
              />
              <select
                value={studentStatus}
                onChange={(e) =>
                  setStudentStatus(
                    e.target.value as "all" | "active" | "suspended"
                  )
                }
                className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs"
              >
                <option value="all">All Accounts</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <div className="bg-[#111827] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xs">
              {students.length === 0 ? (
                <div className="p-6 text-xs text-slate-400">
                  No student accounts found.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#0f172a] border-b border-slate-800 text-slate-400">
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
                    <tbody className="divide-y divide-slate-800">
                      {students.map((s) => {
                        const isSuspended = s.accountStatus === "suspended";
                        return (
                          <tr key={s.id}>
                            <td className="px-4 py-3">
                              <div className="font-bold text-white">
                                {s.fullName}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                @{s.displayName}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-slate-400">{s.email}</td>
                            <td className="px-4 py-3 text-slate-400">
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
                                className="px-2.5 py-1 rounded-lg border border-slate-700 hover:bg-slate-800 font-semibold cursor-pointer"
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
                  className="bg-[#111827] border border-slate-700/80 rounded-2xl p-4 space-y-1 shadow-2xs"
                >
                  <div className="text-xs font-extrabold text-[#60a5fa]">
                    {ADMIN_ROLE_LABELS[r]}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {ADMIN_ROLE_DESCRIPTIONS[r]}
                  </p>
                </div>
              ))}
            </div>

            <div className="bg-[#111827] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-slate-800">
              {adminsList.map((a) => (
                <div
                  key={a.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-sm text-white">
                      {a.fullName}
                    </div>
                    <div className="text-xs text-slate-400">{a.email}</div>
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
                      className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold"
                    >
                      {ADMIN_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ADMIN_ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-slate-800 text-[#60a5fa] text-xs font-bold">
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
          <div className="space-y-5">
            {/* Student Queries & Complaints */}
            <div className="bg-[#111827] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Student Queries &amp; Complaints ({supportReports.length})
                </h3>
                <span className="text-[11px] text-slate-400">
                  {supportReports.filter((r) => r.status === "open").length} open
                </span>
              </div>
              {supportReports.length === 0 ? (
                <div className="p-6 text-xs text-slate-400">
                  No student queries or complaints submitted yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {supportReports.map((rep) => (
                    <div key={rep.id} className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-white">
                            {rep.subject}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[10px] font-semibold uppercase">
                            {rep.category.replace(/_/g, " ")}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              rep.status === "open"
                                ? "bg-amber-950/80 text-amber-300 border border-amber-500/40"
                                : rep.status === "resolved"
                                  ? "bg-emerald-950/80 text-emerald-300 border border-emerald-500/40"
                                  : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            {rep.status}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {rep.senderName} ({rep.senderEmail}) ·{" "}
                          {formatLagosDateTime(rep.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 bg-[#0f172a] rounded-xl p-3 whitespace-pre-wrap">
                        {rep.message}
                      </p>
                      {rep.status === "open" && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateSupportReport(rep, "resolved")
                            }
                            className="px-3.5 py-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold cursor-pointer"
                          >
                            Mark Resolved
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateSupportReport(rep, "dismissed")
                            }
                            className="px-3.5 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* AI Disagreement Flags */}
            <div className="bg-[#111827] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-slate-800">
              <div className="px-4 py-3 border-b border-slate-800">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  AI Disagreement Flags ({flags.length})
                </h3>
              </div>
              {flags.length === 0 ? (
                <div className="p-6 text-xs text-slate-400">
                  No AI disagreement flags right now.
                </div>
              ) : (
                flags.map((flag) => (
                  <div key={flag.id} className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white">
                          {flag.subject} {flag.year}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold">
                          Stored: {flag.storedOption}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-neutral-900 text-white font-bold">
                          AI Suggested: {flag.aiSuggestedOption}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[#60a5fa] text-[10px] font-bold uppercase">
                          {flag.status}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {flag.aiModel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 bg-[#0f172a] rounded-xl p-3">
                      {flag.aiExcerpt}
                    </p>
                    {flag.status === "open" && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleResolveFlag(flag, "resolved", true)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#2563eb] text-white text-xs font-bold cursor-pointer"
                        >
                          Accept AI Answer ({flag.aiSuggestedOption})
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleResolveFlag(flag, "dismissed", false)
                          }
                          className="px-3.5 py-1.5 rounded-lg border border-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          Keep Stored Key ({flag.storedOption}) &amp; Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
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
                className="bg-[#111827] border border-slate-700/80 rounded-2xl p-5 shadow-2xs"
              >
                <div className="text-2xl font-extrabold text-white">
                  {m.value}
                </div>
                <div className="text-xs font-semibold text-slate-400 mt-1">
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
                className="bg-[#111827] border border-slate-700/80 rounded-2xl p-5 space-y-3 shadow-2xs"
              >
                <h2 className="text-sm font-extrabold text-white">
                  Publish Platform Announcement
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Announcement title"
                    className="sm:col-span-2 rounded-xl border border-slate-700 px-3 py-2 text-xs"
                  />
                  <select
                    value={annAudience}
                    onChange={(e) =>
                      setAnnAudience(
                        e.target.value as StoredAnnouncement["audience"]
                      )
                    }
                    className="rounded-xl border border-slate-700 px-3 py-2 text-xs"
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
                  className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#3b82f6] text-white text-xs font-bold cursor-pointer"
                >
                  Publish Notice
                </button>
              </form>
            )}

            <div className="bg-[#111827] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-slate-800">
              {(platform?.announcements ?? []).length === 0 ? (
                <div className="p-6 text-xs text-slate-400">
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
                        <span className="font-bold text-sm text-white">
                          {a.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[#60a5fa] text-[10px] font-bold uppercase">
                          {a.audience}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            a.isPublished
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {a.isPublished ? "Published" : "Hidden"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">{a.body}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleAnnouncement(a)}
                      className="px-3 py-1 rounded-lg border border-slate-700 text-xs font-semibold cursor-pointer"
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
          <div className="bg-[#111827] border border-slate-700/80 rounded-2xl p-5 space-y-4 shadow-2xs max-w-2xl">
            <h2 className="text-sm font-extrabold text-white">
              AI Explanation Controls
            </h2>
            <div className="rounded-xl bg-[#0f172a] border border-slate-800 p-3.5 text-xs space-y-1">
              <div>
                <strong>Active Model (AI_MODEL):</strong> {platform.aiStatus.model}
              </div>
              <div>
                <strong>Provider:</strong> {platform.aiStatus.provider}
              </div>
              <div className="text-slate-400">
                API keys remain strictly server-side. AI explanations are permanently disabled during active mocks and open ranked examinations.
              </div>
            </div>
            <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-800 text-xs">
              <span className="font-bold text-slate-200">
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
            <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-800 text-xs">
              <span className="font-bold text-slate-200">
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
          <div className="bg-[#111827] border border-slate-700/80 rounded-2xl p-5 space-y-4 shadow-2xs max-w-2xl text-xs">
            <h2 className="text-sm font-extrabold text-white">
              Platform-Wide Settings
            </h2>
            <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-800">
              <div>
                <div className="font-bold text-white">
                  Allow Public Student Registration
                </div>
                <div className="text-slate-400">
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
            <label className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-800">
              <div>
                <div className="font-bold text-white">Maintenance Mode</div>
                <div className="text-slate-400">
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
          <div className="bg-[#111827] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xs divide-y divide-slate-800">
            {auditLogs.length === 0 ? (
              <div className="p-6 text-xs text-slate-400">
                No audit logs recorded yet.
              </div>
            ) : (
              auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-4 flex flex-wrap items-start justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-[#60a5fa]">
                      {log.action}{" "}
                      <span className="text-slate-400 font-normal">
                        ({log.targetType}: {log.targetId})
                      </span>
                    </div>
                    <div className="text-slate-300">{log.reason}</div>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(log.createdAt).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </main>
      </div>

      {/* MODAL: Import Questions via CSV */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-700 rounded-2xl max-w-2xl w-full p-5 space-y-4 max-h-[90dvh] overflow-y-auto shadow-xl text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Import Official Questions ({importMode === "json" ? "JSON / JSONL" : "CSV"})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Organized by year. Upload your structured JSON/JSONL or CSV, validate first, then import.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="inline-flex rounded-xl bg-[#0f172a] border border-slate-800 p-1">
              <button
                type="button"
                onClick={() => setImportMode("json")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  importMode === "json"
                    ? "bg-[#2563eb] text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                JSON / JSONL (Recommended)
              </button>
              <button
                type="button"
                onClick={() => setImportMode("csv")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  importMode === "csv"
                    ? "bg-[#2563eb] text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                CSV (18-Column)
              </button>
            </div>

            {importMode === "json" ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0f172a] border border-slate-800 rounded-xl p-3">
                  <span className="text-slate-300">
                    Accepts <code>{`{ passages, questions }`}</code>, JSON arrays, or JSONL. Auto-skips Paper Type meta questions and failed parses.
                  </span>
                  <a
                    href="/api/admin/questions/import-json"
                    download="scrimm-questions-template.json"
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[#60a5fa] font-bold shrink-0"
                  >
                    Download JSON Template ↓
                  </a>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="font-bold text-slate-300">Default Subject</span>
                    <select
                      value={jsonDefaultSubject}
                      onChange={(e) => setJsonDefaultSubject(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
                    >
                      {activeSubjects.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2.5 pt-5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={jsonSkipNovels}
                      onChange={(e) => setJsonSkipNovels(e.target.checked)}
                      className="w-4 h-4 accent-[#2563eb] rounded cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-slate-300">
                      Skip novel-based questions (recommended)
                    </span>
                  </label>
                </div>

                <div className="space-y-2">
                  <label className="block space-y-1">
                    <span className="font-bold text-slate-300">
                      Choose `.json` or `.jsonl` file
                    </span>
                    <input
                      type="file"
                      accept=".json,.jsonl,.ndjson,application/json,text/plain"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const text = await file.text();
                        setJsonText(text);
                        setJsonReport(null);
                      }}
                      className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-slate-300">
                      Or paste JSON / JSONL directly
                    </span>
                    <textarea
                      rows={6}
                      value={jsonText}
                      onChange={(e) => {
                        setJsonText(e.target.value);
                        setJsonReport(null);
                      }}
                      placeholder='{"subject":"English","passages":[...],"questions":[...]}'
                      className="w-full rounded-xl border border-slate-700 px-3 py-2 font-mono text-[11px]"
                    />
                  </label>
                </div>

                {jsonReport && (
                  <div className="rounded-xl bg-[#0f172a] border border-slate-700 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-white">
                        {jsonReport.dryRun ? "Validation Preview" : "Import Completed"}
                      </strong>
                      <span className="text-emerald-400 font-bold">
                        {jsonReport.validCount} / {jsonReport.totalQuestions} valid •{" "}
                        {jsonReport.passagesCount} passages
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[10px] text-slate-300">
                      {jsonReport.skipped.novel > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-800">
                          Skipped novels: {jsonReport.skipped.novel}
                        </span>
                      )}
                      {jsonReport.skipped.meta > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-800">
                          Skipped Paper Type meta: {jsonReport.skipped.meta}
                        </span>
                      )}
                      {jsonReport.skipped.failedParse > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-950 text-amber-300">
                          Failed parse: {jsonReport.skipped.failedParse}
                        </span>
                      )}
                      {jsonReport.skipped.missingPassage > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-red-950 text-red-300">
                          Missing passage: {jsonReport.skipped.missingPassage}
                        </span>
                      )}
                      {jsonReport.skipped.invalidFields > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-red-950 text-red-300">
                          Invalid fields: {jsonReport.skipped.invalidFields}
                        </span>
                      )}
                    </div>

                    {Object.keys(jsonReport.byYear).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(jsonReport.byYear)
                          .sort((a, b) => Number(b[0]) - Number(a[0]))
                          .map(([yr, count]) => (
                            <span
                              key={yr}
                              className="px-2 py-0.5 rounded-full bg-slate-800 text-[#60a5fa] text-[10px] font-bold"
                            >
                              {yr}: {count}
                            </span>
                          ))}
                      </div>
                    )}

                    {jsonReport.issues.length > 0 && (
                      <div className="max-h-32 overflow-y-auto space-y-1 pt-1 border-t border-slate-800">
                        {jsonReport.issues.slice(0, 30).map((iss, idx) => (
                          <div
                            key={idx}
                            className={
                              iss.severity === "error"
                                ? "text-red-300"
                                : "text-amber-300"
                            }
                          >
                            Item {iss.row} [{iss.severity.toUpperCase()}]: {iss.message}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={csvLoading}
                    onClick={() => void handleRunJsonImport(true)}
                    className="px-4 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
                  >
                    {csvLoading ? "Checking..." : "1. Validate Preview"}
                  </button>
                  <button
                    type="button"
                    disabled={csvLoading || !jsonText.trim()}
                    onClick={() => void handleRunJsonImport(false)}
                    className="px-5 py-2 rounded-xl bg-[#2563eb] hover:bg-[#3b82f6] disabled:opacity-50 text-white font-bold cursor-pointer"
                  >
                    {csvLoading ? "Importing..." : "2. Import Valid Questions"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0f172a] border border-slate-800 rounded-xl p-3">
                  <span className="text-slate-300">
                    Use the standard 18-column Scrimm CSV format (supports passages &amp; year grouping).
                  </span>
                  <a
                    href="/api/admin/questions/import-csv"
                    download="scrimm-questions-template.csv"
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[#60a5fa] font-bold shrink-0"
                  >
                    Download CSV Template ↓
                  </a>
                </div>

                <div className="space-y-2">
                  <label className="block space-y-1">
                    <span className="font-bold text-slate-300">
                      Choose `.csv` file
                    </span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const text = await file.text();
                        setCsvText(text);
                        setCsvReport(null);
                      }}
                      className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-slate-300">
                      Or paste CSV content directly
                    </span>
                    <textarea
                      rows={6}
                      value={csvText}
                      onChange={(e) => {
                        setCsvText(e.target.value);
                        setCsvReport(null);
                      }}
                      placeholder="subject,year,question_number,topic,difficulty,question_type,passage_id,passage_title,passage_body,instruction,prompt,option_a,option_b,option_c,option_d,correct_option,explanation,image_url"
                      className="w-full rounded-xl border border-slate-700 px-3 py-2 font-mono text-[11px]"
                    />
                  </label>
                </div>

                {csvReport && (
                  <div className="rounded-xl bg-[#0f172a] border border-slate-700 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-white">
                        {csvReport.dryRun ? "Validation Preview" : "Import Completed"}
                      </strong>
                      <span className="text-emerald-400 font-bold">
                        {csvReport.validCount} / {csvReport.totalRows} valid rows •{" "}
                        {csvReport.passagesCount} passages
                      </span>
                    </div>

                    {Object.keys(csvReport.byYear).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(csvReport.byYear)
                          .sort((a, b) => Number(b[0]) - Number(a[0]))
                          .map(([yr, count]) => (
                            <span
                              key={yr}
                              className="px-2 py-0.5 rounded-full bg-slate-800 text-[#60a5fa] text-[10px] font-bold"
                            >
                              {yr}: {count}
                            </span>
                          ))}
                      </div>
                    )}

                    {csvReport.issues.length > 0 && (
                      <div className="max-h-32 overflow-y-auto space-y-1 pt-1 border-t border-slate-800">
                        {csvReport.issues.slice(0, 30).map((iss, idx) => (
                          <div
                            key={idx}
                            className={
                              iss.severity === "error"
                                ? "text-red-300"
                                : "text-amber-300"
                            }
                          >
                            Row {iss.row} [{iss.severity.toUpperCase()}]: {iss.message}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={csvLoading}
                    onClick={() => void handleRunCsvImport(true)}
                    className="px-4 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
                  >
                    {csvLoading ? "Checking..." : "1. Validate Preview"}
                  </button>
                  <button
                    type="button"
                    disabled={csvLoading || !csvText.trim()}
                    onClick={() => void handleRunCsvImport(false)}
                    className="px-5 py-2 rounded-xl bg-[#2563eb] hover:bg-[#3b82f6] disabled:opacity-50 text-white font-bold cursor-pointer"
                  >
                    {csvLoading ? "Importing..." : "2. Import Valid Questions"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Add Question Manually */}
      {creatingQuestionOpen && (
        <div className="fixed inset-0 z-50 bg-[#2563eb]/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateQuestion}
            className="bg-[#111827] rounded-2xl max-w-xl w-full p-5 space-y-3 max-h-[90dvh] overflow-y-auto shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">
                Add Question to Bank
              </h3>
              <button
                type="button"
                onClick={() => setCreatingQuestionOpen(false)}
                className="text-xs text-slate-400 cursor-pointer"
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
                className="rounded-xl border border-slate-700 px-3 py-2 text-xs"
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
                className="rounded-xl border border-slate-700 px-3 py-2 text-xs"
              />
              <select
                value={newQuestion.difficulty}
                onChange={(e) =>
                  setNewQuestion({
                    ...newQuestion,
                    difficulty: e.target.value as QuestionDifficulty,
                  })
                }
                className="rounded-xl border border-slate-700 px-3 py-2 text-xs"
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
              className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
            />
            <textarea
              required
              rows={3}
              value={newQuestion.prompt}
              onChange={(e) =>
                setNewQuestion({ ...newQuestion, prompt: e.target.value })
              }
              placeholder="Question prompt (supports LaTeX $...$)"
              className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={newQuestion.imageUrl}
              onChange={(e) =>
                setNewQuestion({ ...newQuestion, imageUrl: e.target.value })
              }
              placeholder="Optional image URL (e.g. /images/questions/diagram.svg)"
              className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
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
                  className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs"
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
                className="rounded-xl border border-slate-700 px-3 py-2 text-xs"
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
              className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreatingQuestionOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#2563eb] text-white text-xs font-bold cursor-pointer"
              >
                Save Question
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Student View Preview */}
      {previewQuestion && (
        <div className="fixed inset-0 z-50 bg-[#2563eb]/40 flex items-center justify-center p-4">
          <div className="bg-[#111827] rounded-2xl max-w-xl w-full p-5 space-y-4 max-h-[90dvh] overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="text-xs font-extrabold text-[#60a5fa]">
                Student Preview • {previewQuestion.subject} {previewQuestion.year}
              </div>
              <button
                type="button"
                onClick={() => setPreviewQuestion(null)}
                className="text-xs font-semibold text-slate-400 cursor-pointer"
              >
                Close
              </button>
            </div>
            {previewQuestion.instruction && (
              <p className="text-xs italic text-slate-400">
                {previewQuestion.instruction}
              </p>
            )}
            <div className="text-sm font-semibold text-white">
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
                      : "border-slate-700 text-slate-300"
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
        <div className="fixed inset-0 z-50 bg-[#2563eb]/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveQuestionEdit}
            className="bg-[#111827] rounded-2xl max-w-xl w-full p-5 space-y-3 max-h-[90dvh] overflow-y-auto shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">
                Edit Question ({editingQuestion.subject} {editingQuestion.year})
              </h3>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="text-xs text-slate-400 cursor-pointer"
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
                className="rounded-xl border border-slate-700 px-3 py-2 text-xs"
              />
              <select
                value={editingQuestion.difficulty}
                onChange={(e) =>
                  setEditingQuestion({
                    ...editingQuestion,
                    difficulty: e.target.value as QuestionDifficulty,
                  })
                }
                className="rounded-xl border border-slate-700 px-3 py-2 text-xs"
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
              className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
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
                  className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs"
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
              className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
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
              className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#2563eb] text-white text-xs font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Inspect Student Profile */}
      {inspectingStudent && (
        <div className="fixed inset-0 z-50 bg-[#2563eb]/40 flex items-center justify-center p-4">
          <div className="bg-[#111827] rounded-2xl max-w-lg w-full p-5 space-y-3 shadow-xl text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-extrabold text-white">
                Student Profile — {inspectingStudent.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setInspectingStudent(null)}
                className="text-slate-400 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 bg-[#0f172a] rounded-xl p-3">
              <div>
                <span className="text-slate-400">Display Name:</span>{" "}
                <strong>{inspectingStudent.displayName}</strong>
              </div>
              <div>
                <span className="text-slate-400">Email:</span>{" "}
                <strong>{inspectingStudent.email}</strong>
              </div>
              <div>
                <span className="text-slate-400">Field:</span>{" "}
                <strong className="capitalize">
                  {inspectingStudent.field ?? "Not set"}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Target Score:</span>{" "}
                <strong>{inspectingStudent.targetScore ?? "Not set"}</strong>
              </div>
              <div>
                <span className="text-slate-400">Leaderboard:</span>{" "}
                <strong>
                  {inspectingStudent.leaderboardOptOut ? "Opted out" : "Visible"}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Best Score:</span>{" "}
                <strong>
                  {inspectingStudent.examStats.bestScore !== null
                    ? `${inspectingStudent.examStats.bestScore}%`
                    : "—"}
                </strong>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="font-bold text-slate-200">
                Recent Examination History
              </div>
              {attempts
                .filter((a) => a.userId === inspectingStudent.id)
                .slice(0, 5)
                .map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between border border-slate-800 rounded-lg px-3 py-2"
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
        <div className="fixed inset-0 z-50 bg-[#2563eb]/40 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSuspendOrReactivate(
                suspendingStudent,
                "suspend",
                suspendReason
              );
            }}
            className="bg-[#111827] rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl"
          >
            <h3 className="text-sm font-extrabold text-white">
              Suspend Student Account
            </h3>
            <p className="text-xs text-slate-400">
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
              className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuspendingStudent(null)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-[#2563eb]/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleInvalidateAttempt}
            className="bg-[#111827] rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl"
          >
            <h3 className="text-sm font-extrabold text-white">
              Invalidate Attempt
            </h3>
            <p className="text-xs text-slate-400">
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
              className="w-full rounded-xl border border-slate-700 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInvalidatingAttempt(null)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold cursor-pointer"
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
