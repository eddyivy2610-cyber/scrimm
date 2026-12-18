"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ExamEndedModal } from "@/components/ExamEndedModal";
import {
  ExamResultView,
  type GradedAttemptSummary,
} from "@/components/ExamResultView";
import {
  ExamSetupModal,
  type ExamSetupSelection,
} from "@/components/ExamSetupModal";
import { LeaderboardView } from "@/components/LeaderboardView";
import { NextRankedExamCountdown } from "@/components/NextRankedExamCountdown";
import { NotificationBell } from "@/components/NotificationBell";
import {
  Phase1Preview,
  type PreviewQuestion,
} from "@/components/Phase1Preview";
import { ProfileForm } from "@/components/ProfileForm";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";
import {
  formatDurationCompact,
  type LeaderboardRow,
} from "@/lib/leaderboard-shared";
import type { PublicUser } from "@/lib/user-store";
import type { OptionKey } from "@/models/Question";

type NavSection =
  | "home"
  | "results"
  | "leaderboard"
  | "questions"
  | "result_detail"
  | "bookmarks"
  | "settings";

type ExamBoardKey = "jamb" | "waec" | "neco";

const EXAM_BOARD_CATALOG: Array<{
  id: ExamBoardKey;
  name: string;
  shortTag: string;
  subtitle: string;
  available: boolean;
}> = [
  {
    id: "jamb",
    name: "JAMB / UTME",
    shortTag: "UTME",
    subtitle: "UTME past questions, 4-subject CBT mocks & ranked exams",
    available: true,
  },
  {
    id: "waec",
    name: "WAEC / GCE",
    shortTag: "SSCE",
    subtitle: "WAEC & GCE objective past questions and CBT practice",
    available: false,
  },
  {
    id: "neco",
    name: "NECO / GCE",
    shortTag: "SSCE",
    subtitle: "NECO & GCE past questions and timed exam simulation",
    available: false,
  },
];

interface HomeDashboardProps {
  initialUser: PublicUser | null;
  initialAttempts: GradedAttemptSummary[];
  initialTopEntries: LeaderboardRow[];
  initialCurrentUserRank: LeaderboardRow | null;
  questionsBySubject: Record<string, PreviewQuestion[]>;
  subjects: string[];
}

interface ActiveServerExam {
  attemptId: string;
  sessionToken?: string;
  deadlineAt?: string;
  subjects: string[];
  questionsBySubject: Record<string, PreviewQuestion[]>;
  savedAnswers: Record<string, OptionKey>;
  reviewAnswersMap?: Record<
    string,
    { correctOption: OptionKey; explanation: string }
  >;
}

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getFirstName(fullName: string, fallback: string): string {
  const first = fullName.trim().split(/\s+/)[0];
  return first || fallback;
}

export function HomeDashboard({
  initialUser,
  initialAttempts,
  initialTopEntries,
  initialCurrentUserRank,
  questionsBySubject,
  subjects,
}: HomeDashboardProps) {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(initialUser);
  const [attempts, setAttempts] =
    useState<GradedAttemptSummary[]>(initialAttempts);
  const [section, setSection] = useState<NavSection>("home");
  const [activeBoard, setActiveBoard] = useState<ExamBoardKey>("jamb");
  const [selectedSubject, setSelectedSubject] = useState<string>(
    subjects[0] ?? "English"
  );
  const [examSubjects, setExamSubjects] = useState<string[]>(subjects);
  const [examFieldLabel, setExamFieldLabel] = useState<string | undefined>(
    undefined
  );
  const [activeExam, setActiveExam] = useState<ActiveServerExam | null>(null);
  const [selectedResult, setSelectedResult] =
    useState<GradedAttemptSummary | null>(null);
  const [examEndedModalOpen, setExamEndedModalOpen] = useState(false);
  const [examEndedLoading, setExamEndedLoading] = useState(false);
  const [examError, setExamError] = useState<string | null>(null);
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [authGateReason, setAuthGateReason] = useState<string | null>(null);
  const [testMode, setTestMode] = useState<"test" | "practice" | "review">(
    "practice"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [bookmarks, setBookmarks] = useState<string[]>(
    initialUser?.bookmarkedQuestionIds ?? []
  );
  const pushedHistoryRef = useRef(false);

  // Sync browser Back button so returning from an exam or result view goes back to the dashboard
  // instead of popping back to /auth or an external OAuth referrer.
  useEffect(() => {
    const isSubView = section === "questions" || section === "result_detail";
    if (isSubView && !pushedHistoryRef.current) {
      try {
        window.history.pushState({ scrimmSection: section }, "");
        pushedHistoryRef.current = true;
      } catch {
        // Ignore history pushState errors in restricted contexts
      }
    } else if (!isSubView) {
      pushedHistoryRef.current = false;
    }
  }, [section]);

  useEffect(() => {
    const onPopState = () => {
      pushedHistoryRef.current = false;
      setExamEndedModalOpen(false);
      setExamEndedLoading(false);
      setSelectedResult(null);
      setActiveExam(null);
      setSection((prev) =>
        prev === "questions" || prev === "result_detail" ? "home" : prev
      );
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const returnToDashboard = () => {
    setExamEndedModalOpen(false);
    setExamEndedLoading(false);
    setSelectedResult(null);
    setActiveExam(null);
    setSection("home");
    void refreshAttempts();
  };

  const groupQuestionsBySubject = (
    list: PreviewQuestion[],
    orderedSubjects: string[]
  ) => {
    const grouped: Record<string, PreviewQuestion[]> = {};
    for (const s of orderedSubjects) grouped[s] = [];
    for (const q of list) {
      if (!grouped[q.subject]) grouped[q.subject] = [];
      grouped[q.subject].push(q);
    }
    return grouped;
  };

  const refreshAttempts = async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/exams/attempts", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          attempts?: GradedAttemptSummary[];
        };
        if (data.attempts) setAttempts(data.attempts);
      }
    } catch {
      // Non-blocking refresh
    }
  };

  const openQuestionsPreview = (
    subj?: string,
    mode: "test" | "practice" | "review" = "practice"
  ) => {
    setActiveExam(null);
    setExamSubjects(subjects);
    setExamFieldLabel(undefined);
    if (subj && subjects.includes(subj)) {
      setSelectedSubject(subj);
    }
    setTestMode(mode);
    setSection("questions");
    setMobileNavOpen(false);
  };

  const openMockSetup = () => {
    setMobileNavOpen(false);
    setExamError(null);
    if (!user) {
      setAuthGateReason(
        "Sign in or create a free account to start a full UTME mock exam."
      );
      return;
    }
    setSetupModalOpen(true);
  };

  const handleStartConfiguredMock = async (selection: ExamSetupSelection) => {
    setSetupModalOpen(false);
    setExamError(null);
    const fieldName =
      selection.field.charAt(0).toUpperCase() + selection.field.slice(1);

    try {
      const res = await fetch("/api/exams/mock/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          field: selection.field,
          subjects: selection.subjects,
        }),
      });
      const data = (await res.json()) as {
        attemptId?: string;
        sessionToken?: string;
        subjects?: string[];
        deadlineAt?: string;
        savedAnswers?: Record<string, OptionKey>;
        questions?: PreviewQuestion[];
        error?: string;
      };
      if (!res.ok || !data.attemptId || !data.questions) {
        setExamError(data.error ?? "Unable to start mock exam.");
        return;
      }

      const orderedSubjs = data.subjects ?? selection.subjects;
      setActiveExam({
        attemptId: data.attemptId,
        sessionToken: data.sessionToken,
        deadlineAt: data.deadlineAt,
        subjects: orderedSubjs,
        questionsBySubject: groupQuestionsBySubject(data.questions, orderedSubjs),
        savedAnswers: data.savedAnswers ?? {},
      });
      setExamSubjects(orderedSubjs);
      setExamFieldLabel(fieldName);
      setSelectedSubject(orderedSubjs[0] ?? "English");
      setTestMode("test");
      setSection("questions");

      // Sync profile combination in background
      if (user && selection.subjects.length > 0) {
        fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            field: selection.field,
            subjectCombination: selection.subjects,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { user?: PublicUser } | null) => {
            if (d?.user) setUser(d.user);
          })
          .catch(() => undefined);
      }
    } catch {
      setExamError("Network error while starting mock exam.");
    }
  };

  const openAttemptById = async (
    attemptId: string,
    directReview = false,
    options?: { showCompletionModal?: boolean }
  ) => {
    setExamError(null);
    if (options?.showCompletionModal) {
      setExamEndedModalOpen(true);
      setExamEndedLoading(true);
    }
    try {
      const res = await fetch(`/api/exams/attempts/${attemptId}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        attempt?: GradedAttemptSummary & {
          answers?: Record<string, OptionKey>;
          deadlineAt?: string;
          sessionToken?: string;
          field?: string | null;
        };
        questions?: Array<
          PreviewQuestion & { correctOption?: OptionKey; explanation?: string }
        >;
        reviewAllowed?: boolean;
        error?: string;
      };
      if (!res.ok || !data.attempt || !data.questions) {
        setExamEndedModalOpen(false);
        setExamEndedLoading(false);
        setExamError(data.error ?? "Unable to load attempt.");
        return;
      }

      const orderedSubjs = data.attempt.subjects;
      const grouped = groupQuestionsBySubject(data.questions, orderedSubjs);

      if (data.attempt.status === "in_progress") {
        setExamEndedModalOpen(false);
        setExamEndedLoading(false);
        setActiveExam({
          attemptId: data.attempt.id,
          sessionToken: data.attempt.sessionToken,
          deadlineAt: data.attempt.deadlineAt,
          subjects: orderedSubjs,
          questionsBySubject: grouped,
          savedAnswers: data.attempt.answers ?? {},
        });
        setExamSubjects(orderedSubjs);
        setSelectedSubject(orderedSubjs[0] ?? "English");
        setTestMode("test");
        setSection("questions");
        return;
      }

      const reviewMap: Record<
        string,
        { correctOption: OptionKey; explanation: string }
      > = {};
      for (const q of data.questions) {
        if (q.correctOption) {
          reviewMap[q.sourceHash] = {
            correctOption: q.correctOption,
            explanation: q.explanation ?? "",
          };
        }
      }

      const summary: GradedAttemptSummary = {
        ...data.attempt,
        reviewAllowed: Boolean(data.reviewAllowed),
      };
      setSelectedResult(summary);
      setActiveExam({
        attemptId: data.attempt.id,
        subjects: orderedSubjs,
        questionsBySubject: grouped,
        savedAnswers: data.attempt.answers ?? {},
        reviewAnswersMap: reviewMap,
      });

      if (options?.showCompletionModal) {
        setExamEndedLoading(false);
      } else if (directReview && summary.reviewAllowed) {
        setExamSubjects(orderedSubjs);
        setSelectedSubject(orderedSubjs[0] ?? "English");
        setTestMode("review");
        setSection("questions");
      } else {
        setSection("result_detail");
      }
      void refreshAttempts();
    } catch {
      setExamEndedModalOpen(false);
      setExamEndedLoading(false);
      setExamError("Network error while loading exam attempt.");
    }
  };

  const handleToggleBookmark = async (questionKey: string) => {
    if (!user) {
      setAuthGateReason("Sign in to save bookmarks to your account.");
      return;
    }
    setBookmarks((prev) =>
      prev.includes(questionKey)
        ? prev.filter((k) => k !== questionKey)
        : [...prev, questionKey]
    );
    try {
      const res = await fetch("/api/bookmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionKey }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          bookmarkedQuestionIds?: string[];
        };
        if (data.bookmarkedQuestionIds) {
          setBookmarks(data.bookmarkedQuestionIds);
        }
      }
    } catch {
      // Keep optimistic UI state on temporary network error
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setProfileMenuOpen(false);
    router.refresh();
  };

  const filteredSubjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter((s) => s.toLowerCase().includes(q));
  }, [subjects, searchQuery]);

  const keepGoingRows = useMemo<LeaderboardRow[]>(() => {
    if (!user || user.leaderboardOptOut || !initialCurrentUserRank) {
      return initialTopEntries.slice(0, 5);
    }
    const topFour = initialTopEntries.slice(0, 4);
    if (topFour.some((r) => r.userId === initialCurrentUserRank.userId)) {
      return initialTopEntries.slice(0, 5);
    }
    return [...topFour, initialCurrentUserRank];
  }, [user, initialTopEntries, initialCurrentUserRank]);

  const activeInProgressAttempt = useMemo(
    () => attempts.find((a) => a.status === "in_progress") ?? null,
    [attempts]
  );

  const completedAttempts = useMemo(
    () =>
      attempts.filter(
        (a) => a.status === "submitted" || a.status === "auto_submitted"
      ),
    [attempts]
  );

  const bookmarkedQuestions = useMemo(() => {
    if (!user || bookmarks.length === 0) return [];
    const set = new Set(bookmarks);
    const items: PreviewQuestion[] = [];
    for (const subj of subjects) {
      for (const q of questionsBySubject[subj] ?? []) {
        if (set.has(q.sourceHash)) items.push(q);
      }
    }
    return items;
  }, [user, bookmarks, subjects, questionsBySubject]);

  const authPromptModal = authGateReason && (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={() => setAuthGateReason(null)}
    >
      <div
        className="w-full max-w-sm bg-white rounded-2xl border border-gray-200 shadow-2xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1.5">
          <h2 className="text-lg font-extrabold text-gray-900">
            Account Required
          </h2>
          <p className="text-xs sm:text-sm text-gray-600">{authGateReason}</p>
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setAuthGateReason(null)}
            className="px-4 py-2 rounded-full border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            Not now
          </button>
          <Link
            href="/auth"
            className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold shadow-xs"
          >
            Login / Sign Up →
          </Link>
        </div>
      </div>
    </div>
  );

  if (section === "result_detail" && selectedResult) {
    return (
      <ExamResultView
        result={selectedResult}
        onReviewAnswers={() => {
          if (!activeExam) return;
          setExamSubjects(activeExam.subjects);
          setSelectedSubject(activeExam.subjects[0] ?? "English");
          setTestMode("review");
          setSection("questions");
        }}
        onBackHome={returnToDashboard}
      />
    );
  }

  if (section === "questions") {
    const activeQs = activeExam?.questionsBySubject ?? questionsBySubject;
    const activeSubjs = activeExam?.subjects ?? examSubjects;
    return (
      <>
        <Phase1Preview
          key={`${activeExam?.attemptId ?? "practice"}-${testMode}`}
          questionsBySubject={activeQs}
          subjects={activeSubjs}
          initialSubject={selectedSubject}
          initialMode={testMode}
          fieldLabel={examFieldLabel}
          isAuthenticated={Boolean(user)}
          initialBookmarkedKeys={user ? bookmarks : []}
          attemptId={testMode === "test" ? activeExam?.attemptId : undefined}
          sessionToken={
            testMode === "test" ? activeExam?.sessionToken : undefined
          }
          deadlineAt={testMode === "test" ? activeExam?.deadlineAt : undefined}
          initialAnswers={activeExam?.savedAnswers}
          reviewAnswersMap={
            testMode === "review" ? activeExam?.reviewAnswersMap : undefined
          }
          onExamSubmitted={(id) =>
            void openAttemptById(id, false, { showCompletionModal: true })
          }
          onToggleBookmark={handleToggleBookmark}
          onRequireAuth={(reason) => setAuthGateReason(reason)}
          onBackHome={returnToDashboard}
        />
        <ExamEndedModal
          open={examEndedModalOpen}
          loading={examEndedLoading}
          result={selectedResult}
          onViewResults={() => {
            setExamEndedModalOpen(false);
            setExamEndedLoading(false);
            if (selectedResult) {
              setSection("result_detail");
            }
          }}
          onBackHome={returnToDashboard}
        />
        {authPromptModal}
      </>
    );
  }

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "home",
      label: "Home",
      icon: (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
          <path d="M12 3.17 3.29 10.6a1 1 0 0 0 .65 1.76H6v7.14a1 1 0 0 0 1 1h3.5v-5.5h3v5.5H17a1 1 0 0 0 1-1v-7.14h2.06a1 1 0 0 0 .65-1.76L12 3.17Z" />
        </svg>
      ),
    },
    {
      id: "leaderboard",
      label: "Leaderboard",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          className="w-4 h-4"
        >
          <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: "questions",
      label: "Past Questions",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          className="w-4 h-4"
        >
          <rect x="5" y="3.5" width="14" height="17" rx="2" />
          <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: "bookmarks",
      label: "Bookmarks",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          className="w-4 h-4"
        >
          <path
            d="M6.5 4.5h11a1 1 0 0 1 1 1v15l-6.5-4-6.5 4v-15a1 1 0 0 1 1-1Z"
            strokeLinejoin="round"
          />
        </svg>
      ),
    },
    {
      id: "results",
      label: "My Results",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="w-4 h-4"
        >
          <path d="M4 20h16M7 20v-6m5 6V9m5 11V5" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: "settings",
      label: "Settings",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className="w-4 h-4"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.2.64.78 1.08 1.45 1.09H21a2 2 0 1 1 0 4h-.09c-.67.01-1.25.45-1.51 1.09Z" />
        </svg>
      ),
    },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full justify-between relative overflow-hidden">
      <div>
        {/* Brand Logo */}
        <div className="flex items-center gap-2.5 px-5 pt-6 pb-8">
          <ScrimmLogoMark size="md" />
          <span className="text-xl font-extrabold tracking-tight text-gray-900 leading-none">
            scrimm
            <sub className="text-[#2563eb] text-xs font-extrabold ml-0.5">
              edu
            </sub>
          </span>
        </div>

        {/* Navigation Links */}
        <nav className="px-3 space-y-1.5" aria-label="Main navigation">
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === "questions") {
                    openQuestionsPreview();
                  } else {
                    setSection(item.id);
                    setMobileNavOpen(false);
                  }
                }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm transition-colors cursor-pointer ${
                  active
                    ? "bg-[#eff6ff] text-[#1d4ed8] font-semibold"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 font-medium"
                }`}
              >
                <span className={active ? "text-[#2563eb]" : "text-gray-500"}>
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom About Scrimm Card + Blue Corner Wave */}
      <div className="px-4 pb-8 pt-6 relative z-10">
        <div className="rounded-2xl bg-[#eff6ff] border border-[#bfdbfe]/80 p-4 text-center shadow-xs">
          <div className="mx-auto mb-2 w-8 h-8 rounded-xl bg-white border border-[#bfdbfe] flex items-center justify-center text-[#2563eb]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="w-4 h-4"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path
                d="M12 16v-4m0-3.5h.01"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h3 className="text-sm font-bold text-gray-900">About Scrimm</h3>
          <p className="text-xs text-gray-600 mt-1 leading-relaxed">
            Competitive learning &amp;
            <br />
            CBT simulation guide.
          </p>
          <Link
            href="/about"
            onClick={() => setMobileNavOpen(false)}
            className="mt-3 block w-full bg-[#2563eb] hover:bg-[#1d4ed8] transition-colors text-white font-bold text-xs py-2 px-4 rounded-full shadow-xs"
          >
            How It Works
          </Link>
        </div>
      </div>

      {/* Decorative bottom-left curved accent */}
      <svg
        viewBox="0 0 220 70"
        className="absolute bottom-0 left-0 w-full h-14 pointer-events-none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0,15 C75,10 135,35 215,70 L0,70 Z"
          fill="#bfdbfe"
          opacity="0.75"
        />
        <path
          d="M0,32 C55,28 100,48 145,70 L0,70 Z"
          fill="#2563eb"
          opacity="0.85"
        />
      </svg>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-gray-900 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-60 xl:w-64 bg-white border-r border-gray-200/80 shrink-0">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/30"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-white h-full shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Search & Profile Header */}
        <header className="relative z-30 bg-white/85 backdrop-blur-xs border-b border-gray-200/70 px-4 sm:px-8 py-3.5">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 max-w-md">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-2 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="w-5 h-5"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
                </svg>
              </button>

              <div className="relative flex-1">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search for subjects or exams..."
                  className="w-full bg-[#f3f4f6] border border-transparent focus:border-[#2563eb] focus:bg-white rounded-full pl-10 pr-4 py-2 text-xs sm:text-sm text-gray-800 placeholder:text-gray-400 outline-none transition-colors"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 relative">
              <NotificationBell
                isAuthenticated={Boolean(user)}
                onOpen={() => setProfileMenuOpen(false)}
              />

              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => setProfileMenuOpen((v) => !v)}
                    className="flex items-center gap-2 cursor-pointer rounded-full pl-1 pr-2 py-1 hover:bg-gray-100 transition-colors"
                  >
                    <div className="w-9 h-9 rounded-full bg-[#1e3a8a] text-white text-xs font-bold flex items-center justify-center">
                      {getUserInitials(user.displayName || user.fullName)}
                    </div>
                    <span className="text-xs font-semibold text-gray-800 hidden sm:inline">
                      {user.displayName}
                    </span>
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="w-4 h-4 text-gray-500 hidden sm:block"
                    >
                      <path d="m6 9 6 6 6-6" strokeLinecap="round" />
                    </svg>
                  </button>

                  {profileMenuOpen && (
                    <div className="absolute right-0 top-12 z-40 w-52 bg-white border border-gray-200 rounded-2xl shadow-lg p-2 space-y-1 text-xs">
                      <div className="px-3 py-2 border-b border-gray-100">
                        <div className="font-bold text-gray-900 truncate">
                          {user.fullName}
                        </div>
                        <div className="text-[11px] text-gray-500 truncate">
                          {user.email}
                        </div>
                      </div>
                      {user.role === "admin" && (
                        <Link
                          href="/devmod"
                          onClick={() => setProfileMenuOpen(false)}
                          className="block w-full text-left px-3 py-2 rounded-xl hover:bg-[#eff6ff] text-[#1d4ed8] font-bold"
                        >
                          Scrimm Admin →
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSection("settings");
                          setProfileMenuOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#eff6ff] text-gray-700 font-semibold cursor-pointer"
                      >
                        Profile &amp; Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-red-50 text-red-600 font-semibold cursor-pointer"
                      >
                        Sign out
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <Link
                    href="/auth"
                    className="px-4 py-2 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-800 transition-colors"
                  >
                    Login
                  </Link>
                  <Link
                    href="/auth"
                    className="px-4 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-bold text-white shadow-2xs transition-colors"
                  >
                    Sign Up
                  </Link>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Dashboard Body */}
        <main className="flex-1 px-4 sm:px-8 py-6">
          <div className="max-w-6xl mx-auto space-y-6">
            {section === "home" ? (
              <>
                {examError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                    {examError}
                  </div>
                )}

                {user && activeInProgressAttempt && (
                  <section className="rounded-2xl bg-[#eff6ff] border border-[#93c5fd] px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                    <div>
                      <div className="text-sm font-extrabold text-[#1d4ed8]">
                        Mock Exam In Progress
                      </div>
                      <p className="text-xs text-gray-700 mt-0.5">
                        {activeInProgressAttempt.subjects.join(" · ")} — your
                        server timer is still running. Resume where you left
                        off.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void openAttemptById(activeInProgressAttempt.id)
                      }
                      className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold shadow-xs cursor-pointer"
                    >
                      Resume Exam →
                    </button>
                  </section>
                )}

                {/* Hero Banner */}
                <section
                  className="relative overflow-hidden rounded-2xl px-6 sm:px-10 py-7 sm:py-8 shadow-xs border border-[#bfdbfe]/80"
                  style={{
                    background:
                      "linear-gradient(115deg, #f0f7ff 0%, #dbeafe 58%, #bfdbfe 100%)",
                  }}
                >
                  <div className="relative z-10 max-w-lg space-y-3">
                    <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gray-900">
                      {user
                        ? `Hello ${getFirstName(user.fullName, user.displayName)}, ready for your next challenge?`
                        : "Welcome to Scrimm edu"}
                    </h1>
                    <p className="text-sm sm:text-base text-gray-700">
                      Let&apos;s get you ready for your next exam.
                    </p>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={openMockSetup}
                        className="inline-flex items-center gap-2 bg-[#2563eb] hover:bg-[#1d4ed8] transition-colors text-white font-bold text-xs sm:text-sm px-6 py-2.5 rounded-full shadow-xs cursor-pointer"
                      >
                        <span>Start a Practice Test</span>
                        <span aria-hidden="true">›</span>
                      </button>
                    </div>
                  </div>

                  {/* Checklist & Pencil Illustration */}
                  <div className="hidden md:block absolute right-8 lg:right-14 top-1/2 -translate-y-1/2 pointer-events-none">
                    <svg
                      viewBox="0 0 240 165"
                      className="w-56 h-36"
                      aria-hidden="true"
                    >
                      {/* Spark lines */}
                      <path
                        d="M28 56 L12 44 M24 72 L6 72 M32 88 L16 100"
                        stroke="#3b82f6"
                        strokeWidth="4.5"
                        strokeLinecap="round"
                      />
                      {/* Checklist Card */}
                      <g transform="rotate(8 135 82)">
                        <rect
                          x="68"
                          y="14"
                          width="124"
                          height="140"
                          rx="12"
                          fill="#ffffff"
                          opacity="0.96"
                        />
                        {[36, 70, 104].map((y, idx) => (
                          <g key={y}>
                            <rect
                              x="84"
                              y={y}
                              width="20"
                              height="20"
                              rx="4"
                              fill="#dbeafe"
                            />
                            <path
                              d={`M89 ${y + 10} l4 4 l7 -8`}
                              fill="none"
                              stroke="#1d4ed8"
                              strokeWidth="2.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <rect
                              x="114"
                              y={y + 6}
                              width={idx === 1 ? 58 : 64}
                              height="7"
                              rx="3.5"
                              fill="#e5e7eb"
                            />
                          </g>
                        ))}
                      </g>
                      {/* Pencil */}
                      <g transform="rotate(-44 190 95)">
                        <rect
                          x="145"
                          y="84"
                          width="74"
                          height="15"
                          rx="3"
                          fill="#2563eb"
                        />
                        <rect
                          x="212"
                          y="84"
                          width="14"
                          height="15"
                          rx="2"
                          fill="#1e293b"
                        />
                        <polygon points="145,84 130,91.5 145,99" fill="#bfdbfe" />
                        <polygon points="135,89 130,91.5 135,94" fill="#1e293b" />
                      </g>
                    </svg>
                  </div>
                </section>

                {/* Examination Boards Categorization */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold text-gray-900">
                        Examination Boards
                      </h2>
                      <p className="text-xs text-gray-500">
                        Choose an exam category to browse past questions or
                        launch a CBT simulation.
                      </p>
                    </div>
                    <Link
                      href="/about"
                      className="text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8]"
                    >
                      About Scrimm Edu →
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    {EXAM_BOARD_CATALOG.map((board) => {
                      const isSelected = activeBoard === board.id;
                      return (
                        <button
                          key={board.id}
                          type="button"
                          onClick={() => setActiveBoard(board.id)}
                          className={`group text-left rounded-2xl border p-4 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                            isSelected
                              ? "bg-[#eff6ff]/70 border-[#2563eb] ring-2 ring-[#2563eb]/15 shadow-xs"
                              : board.available
                                ? "bg-white border-gray-200/80 hover:border-[#93c5fd] shadow-2xs"
                                : "bg-white/75 border-gray-200/80 hover:border-gray-300"
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-extrabold shrink-0 ${
                                board.available
                                  ? isSelected
                                    ? "bg-[#2563eb] text-white"
                                    : "bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]"
                                  : "bg-gray-100 text-gray-500 border border-gray-200"
                              }`}
                            >
                              {board.shortTag}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-extrabold text-gray-900">
                                  {board.name}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    board.available
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : "bg-amber-50 text-amber-700 border border-amber-200"
                                  }`}
                                >
                                  {board.available ? "Available" : "Coming Soon"}
                                </span>
                              </div>
                              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                                {board.subtitle}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-base leading-none mt-0.5 shrink-0 ${
                              isSelected
                                ? "text-[#2563eb]"
                                : "text-gray-300 group-hover:text-gray-500"
                            }`}
                          >
                            ›
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Active Board Hub: JAMB Live vs WAEC/NECO Coming Soon */}
                {activeBoard === "jamb" ? (
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h2 className="text-base sm:text-lg font-extrabold text-gray-900">
                          JAMB UTME Hub
                        </h2>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#eff6ff] border border-[#bfdbfe] text-[#1d4ed8] text-[11px] font-bold">
                          {subjects.length} Subjects
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {subjects.map((subj) => (
                          <button
                            key={subj}
                            type="button"
                            onClick={() => openQuestionsPreview(subj, "practice")}
                            className="px-3 py-1 rounded-full bg-white hover:bg-[#eff6ff] border border-gray-200 hover:border-[#93c5fd] text-xs font-semibold text-gray-700 hover:text-[#1d4ed8] transition-colors cursor-pointer"
                          >
                            {subj}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 4 Quick Action Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {[
                        {
                          title: "Take a JAMB Mock",
                          subtitle: "Choose field & up to 4 subjects",
                          onClick: openMockSetup,
                          icon: (
                            <div className="w-8 h-8 rounded-full bg-[#2563eb] text-white flex items-center justify-center">
                              <svg
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                className="w-4 h-4 ml-0.5"
                              >
                                <path d="M8 5.5v13l11-6.5-11-6.5Z" />
                              </svg>
                            </div>
                          ),
                        },
                        {
                          title: "Browse Past Questions",
                          subtitle: "Practice by year with feedback",
                          onClick: () =>
                            openQuestionsPreview(undefined, "practice"),
                          icon: (
                            <div className="w-8 h-8 rounded-lg text-[#1e3a8a] flex items-center justify-center">
                              <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.4"
                                className="w-6 h-6"
                              >
                                <path
                                  d="M4 7h10M4 12h16M4 17h12"
                                  strokeLinecap="round"
                                />
                              </svg>
                            </div>
                          ),
                        },
                        {
                          title: "View Results",
                          subtitle: "Track your UTME progress",
                          onClick: () => setSection("results"),
                          icon: (
                            <div className="w-8 h-8 rounded-lg text-[#1e3a8a] flex items-center justify-center">
                              <svg
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                className="w-6 h-6"
                              >
                                <rect x="4" y="13" width="3.5" height="7" rx="1" />
                                <rect
                                  x="10.25"
                                  y="9"
                                  width="3.5"
                                  height="11"
                                  rx="1"
                                />
                                <rect x="16.5" y="4" width="3.5" height="16" rx="1" />
                              </svg>
                            </div>
                          ),
                        },
                        {
                          title: "My Bookmarks",
                          subtitle: "Saved revision questions",
                          onClick: () => setSection("bookmarks"),
                          icon: (
                            <div className="w-8 h-8 rounded-lg text-[#1e3a8a] flex items-center justify-center">
                              <svg
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                className="w-6 h-6"
                              >
                                <path d="M6 3.5h12a1 1 0 0 1 1 1v16l-7-4.2-7 4.2v-16a1 1 0 0 1 1-1Z" />
                              </svg>
                            </div>
                          ),
                        },
                      ].map((card) => (
                        <button
                          key={card.title}
                          type="button"
                          onClick={card.onClick}
                          className="group text-left bg-white hover:border-[#3b82f6] border border-gray-200/80 rounded-2xl p-5 shadow-2xs hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between min-h-[112px]"
                        >
                          <div>{card.icon}</div>
                          <div className="mt-4 flex items-end justify-between gap-2">
                            <div>
                              <div className="text-sm font-bold text-gray-900">
                                {card.title}
                              </div>
                              <div className="text-xs text-gray-500 mt-0.5">
                                {card.subtitle}
                              </div>
                            </div>
                            <span className="text-gray-400 group-hover:text-[#2563eb] text-lg leading-none">
                              ›
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                ) : (
                  <section className="rounded-2xl bg-white border border-gray-200/80 p-6 sm:p-8 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 animate-fade-up">
                    <div className="space-y-2 max-w-xl">
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                        Coming Soon · {activeBoard === "waec" ? "WAEC / GCE" : "NECO / GCE"}
                      </span>
                      <h3 className="text-lg sm:text-xl font-extrabold text-gray-900">
                        {activeBoard === "waec"
                          ? "WAEC / GCE CBT Simulator is on the way"
                          : "NECO / GCE CBT Simulator is on the way"}
                      </h3>
                      <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
                        We&apos;re curating verified{" "}
                        {activeBoard === "waec" ? "WAEC" : "NECO"} past
                        questions, year-by-year drills, and timed CBT mocks so
                        you can practise and compete on Scrimm Edu. In the
                        meantime, sharpen your speed with JAMB UTME.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setActiveBoard("jamb")}
                        className="px-5 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
                      >
                        Switch to JAMB UTME
                      </button>
                      <Link
                        href="/about"
                        className="px-4 py-2.5 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs sm:text-sm font-semibold text-gray-700 transition-colors"
                      >
                        Learn More
                      </Link>
                    </div>
                  </section>
                )}

                {/* Live Subject Filter Results (when searching) */}
                {searchQuery.trim() && (
                  <section className="bg-white border border-gray-200 rounded-2xl p-4">
                    <div className="text-xs font-semibold text-gray-500 mb-2">
                      Matching Subjects ({filteredSubjects.length})
                    </div>
                    {filteredSubjects.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {filteredSubjects.map((subj) => (
                          <button
                            key={subj}
                            type="button"
                            onClick={() => openQuestionsPreview(subj)}
                            className="px-3.5 py-1.5 rounded-full bg-[#eff6ff] hover:bg-[#2563eb] hover:text-white text-xs font-semibold text-[#1d4ed8] cursor-pointer transition-colors"
                          >
                            {subj} ({questionsBySubject[subj]?.length ?? 0} Qs) →
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-gray-500">
                        No subjects match &ldquo;{searchQuery}&rdquo;.
                      </p>
                    )}
                  </section>
                )}

                {/* Bottom Row: Recent Activity + Keep Going! */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  <div className="lg:col-span-8 flex flex-col space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-extrabold text-gray-900">
                        Recent Activity
                      </h2>
                      <button
                        type="button"
                        onClick={() => setSection("results")}
                        className="text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8] cursor-pointer"
                      >
                        See all →
                      </button>
                    </div>

                    {user ? (
                      completedAttempts.length > 0 ? (
                        <div className="space-y-2.5">
                          {completedAttempts.slice(0, 2).map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => void openAttemptById(att.id)}
                              className="w-full text-left bg-white hover:border-[#3b82f6] border border-gray-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs transition-all flex items-center justify-between gap-4 cursor-pointer"
                            >
                              <div className="flex items-center gap-4 min-w-0">
                                <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                                  <svg
                                    viewBox="0 0 24 24"
                                    fill="currentColor"
                                    className="w-6 h-6"
                                  >
                                    <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm4.71 8.29-5.25 5.25a1 1 0 0 1-1.41 0l-2.5-2.5a1 1 0 1 1 1.41-1.41l1.8 1.79 4.54-4.54a1 1 0 0 1 1.41 1.41Z" />
                                  </svg>
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm sm:text-base font-bold text-gray-900 truncate">
                                    {att.mode === "ranked"
                                      ? "Ranked Exam"
                                      : "Mock Exam"}{" "}
                                    · {att.subjects.join(", ")}
                                  </div>
                                  <div className="text-xs text-gray-500 mt-0.5">
                                    {att.status === "auto_submitted"
                                      ? "Auto-Submitted"
                                      : "Completed"}{" "}
                                    · {formatDurationCompact(att.timeTakenSeconds)}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-3 shrink-0">
                                <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold text-xs sm:text-sm tabular-nums">
                                  {att.category === "full_mock"
                                    ? `${att.score}/${att.maxScore}`
                                    : `${att.percentage}%`}
                                </span>
                                <span className="text-gray-400 text-lg">›</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="w-full bg-white border border-gray-200/80 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <div className="text-sm font-bold text-gray-900">
                              No completed exams yet
                            </div>
                            <div className="text-xs text-gray-500 mt-0.5">
                              Take your first timed mock exam to see per-subject
                              scores and review answers here.
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={openMockSetup}
                            className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold shrink-0 cursor-pointer"
                          >
                            Start a Mock Exam
                          </button>
                        </div>
                      )
                    ) : (
                      <div className="w-full bg-white border border-gray-200/80 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-bold text-gray-900">
                            Track your UTME mock &amp; practice scores
                          </div>
                          <div className="text-xs text-gray-500 mt-0.5">
                            Sign in to save your test history, bookmarks, and
                            personal results.
                          </div>
                        </div>
                        <Link
                          href="/auth"
                          className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold shrink-0"
                        >
                          Login / Sign Up
                        </Link>
                      </div>
                    )}
                  </div>

                  {/* Keep Going! Card */}
                  <div className="lg:col-span-4 rounded-2xl bg-[#eff6ff] border border-[#bfdbfe]/80 p-5 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-[#dbeafe] text-[#2563eb] flex items-center justify-center shrink-0">
                          <svg
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            className="w-4 h-4"
                          >
                            <path d="M18 4h-2V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v1H6a2 2 0 0 0-2 2v2a4 4 0 0 0 4 4h.2A5 5 0 0 0 11 14.9V18H8v2h8v-2h-3v-3.1A5 5 0 0 0 15.8 12h.2a4 4 0 0 0 4-4V6a2 2 0 0 0-2-2ZM6 8V6h2v4a2 2 0 0 1-2-2Zm12 0a2 2 0 0 1-2 2V6h2v2Z" />
                          </svg>
                        </div>
                        <div>
                          <h3 className="text-sm font-extrabold text-gray-900">
                            Keep Going!
                          </h3>
                          <p className="text-[11px] text-gray-600">
                            {user && !user.leaderboardOptOut
                              ? "Top students & your rank"
                              : "Top 5 students"}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSection("leaderboard")}
                        className="text-xs font-semibold text-[#2563eb] hover:text-[#1d4ed8] cursor-pointer shrink-0"
                      >
                        See all →
                      </button>
                    </div>

                    <NextRankedExamCountdown variant="compact" />

                    {keepGoingRows.length > 0 ? (
                      <div className="space-y-1.5">
                        {keepGoingRows.map((student, idx) => {
                          const showGap =
                            idx === 4 &&
                            student.isCurrentUser &&
                            student.rank > 5;
                          return (
                            <React.Fragment key={student.userId}>
                              {showGap && (
                                <div className="text-center text-[10px] leading-none text-gray-400 tracking-widest py-0.5">
                                  •••
                                </div>
                              )}
                              <div
                                className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs ${
                                  student.isCurrentUser
                                    ? "bg-[#2563eb] text-white font-bold shadow-2xs"
                                    : "bg-white/85 text-gray-800 border border-[#dbeafe]"
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-5 text-[11px] font-extrabold tabular-nums shrink-0 ${
                                      student.isCurrentUser
                                        ? "text-blue-100"
                                        : "text-[#2563eb]"
                                    }`}
                                  >
                                    #{student.rank}
                                  </span>
                                  <span className="truncate font-semibold">
                                    {student.displayName}
                                  </span>
                                </div>
                                <span
                                  className={`tabular-nums font-bold shrink-0 ${
                                    student.isCurrentUser
                                      ? "text-white"
                                      : "text-gray-700"
                                  }`}
                                >
                                  {student.score}/{student.maxScore}
                                </span>
                              </div>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-xl bg-white/80 border border-[#dbeafe] p-3.5 text-xs text-gray-600 leading-relaxed">
                        No rankings available yet. Complete a timed mock exam to
                        appear on the weekly board!
                      </div>
                    )}
                  </div>
                </section>
              </>
            ) : section === "leaderboard" ? (
              <LeaderboardView
                isAuthenticated={Boolean(user)}
                availableSubjects={subjects}
                onStartTest={openMockSetup}
              />
            ) : section === "settings" ? (
              <section className="bg-white border border-gray-200 rounded-2xl p-6 sm:p-8">
                {user ? (
                  <ProfileForm
                    user={user}
                    availableSubjects={subjects}
                    title="Profile & UTME Settings"
                    subtitle="Update your phone number, target score, UTME subject combination, and leaderboard privacy."
                    submitLabel="Save Changes"
                    onSaved={(updated) => setUser(updated)}
                  />
                ) : (
                  <div className="space-y-3">
                    <h1 className="text-xl font-extrabold text-gray-900">
                      Settings
                    </h1>
                    <p className="text-sm text-gray-600">
                      Sign in or create an account to save your UTME subject
                      combination, target score, and leaderboard preferences.
                    </p>
                    <div className="pt-2 flex gap-3">
                      <Link
                        href="/auth"
                        className="px-5 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-bold text-white"
                      >
                        Login or Sign Up
                      </Link>
                    </div>
                  </div>
                )}
              </section>
            ) : section === "bookmarks" ? (
              <section className="bg-white border border-gray-200 rounded-2xl p-6 sm:p-8 space-y-4">
                {!user ? (
                  <div className="space-y-3">
                    <h1 className="text-xl font-extrabold text-gray-900">
                      Bookmarks
                    </h1>
                    <p className="text-sm text-gray-600">
                      Sign in or create an account to save bookmarks and revisit
                      them anytime.
                    </p>
                    <div className="pt-2">
                      <Link
                        href="/auth"
                        className="inline-block px-5 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-bold text-white"
                      >
                        Login or Sign Up
                      </Link>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h1 className="text-xl font-extrabold text-gray-900">
                          Bookmarks
                        </h1>
                        <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
                          {bookmarkedQuestions.length} saved{" "}
                          {bookmarkedQuestions.length === 1
                            ? "question"
                            : "questions"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          openQuestionsPreview(undefined, "practice")
                        }
                        className="px-4 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-bold text-white cursor-pointer"
                      >
                        Practice Questions →
                      </button>
                    </div>

                    {bookmarkedQuestions.length > 0 ? (
                      <div className="space-y-2.5">
                        {bookmarkedQuestions.map((q) => (
                          <div
                            key={q.sourceHash}
                            className="p-4 rounded-xl border border-gray-200 flex items-center justify-between gap-4"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#2563eb]">
                                {q.subject} · {q.year}
                              </div>
                              <div className="text-sm font-medium text-gray-800 truncate mt-0.5">
                                {q.prompt}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                openQuestionsPreview(q.subject, "practice")
                              }
                              className="px-3.5 py-1.5 rounded-full bg-[#eff6ff] hover:bg-[#dbeafe] text-xs font-bold text-[#1d4ed8] shrink-0 cursor-pointer"
                            >
                              Practice
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-gray-600">
                        Questions you bookmark during practice or tests will
                        appear here.
                      </p>
                    )}
                  </>
                )}
              </section>
            ) : (
              <section className="bg-white border border-gray-200 rounded-2xl p-6 sm:p-8 space-y-3">
                <h1 className="text-xl font-extrabold text-gray-900">
                  My Results
                </h1>
                {!user ? (
                  <>
                    <p className="text-sm text-gray-600">
                      Sign in or create an account to view your personal mock
                      scores, subject breakdowns, and exam history.
                    </p>
                    <div className="pt-2 flex gap-3">
                      <button
                        type="button"
                        onClick={() => setSection("home")}
                        className="px-4 py-2 rounded-full bg-gray-100 hover:bg-gray-200 text-xs font-semibold text-gray-800 cursor-pointer"
                      >
                        ← Back to Home
                      </button>
                      <Link
                        href="/auth"
                        className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-bold text-white"
                      >
                        Login or Sign Up
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="space-y-4">
                    {completedAttempts.length > 0 ? (
                      <div className="space-y-2.5">
                        {completedAttempts.map((att) => (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => void openAttemptById(att.id)}
                            className="w-full text-left p-4 rounded-xl border border-gray-200 hover:border-[#3b82f6] flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors"
                          >
                            <div>
                              <div className="text-sm font-bold text-gray-900">
                                {att.mode === "ranked"
                                  ? "Ranked Examination"
                                  : "Mock Examination"}{" "}
                                · {att.subjects.join(", ")}
                              </div>
                              <div className="text-xs text-gray-500 mt-0.5">
                                {att.status === "auto_submitted"
                                  ? "Auto-Submitted"
                                  : "Submitted"}{" "}
                                · Time:{" "}
                                {formatDurationCompact(att.timeTakenSeconds)}
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="px-3 py-1 rounded-full bg-[#eff6ff] text-[#1d4ed8] font-bold text-xs tabular-nums">
                                {att.category === "full_mock"
                                  ? `${att.score}/${att.maxScore}`
                                  : `${att.percentage}%`}
                              </span>
                              <span className="text-xs font-semibold text-[#2563eb]">
                                View →
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-gray-600">
                        Your completed mock exams and ranked examination scores
                        will appear here.
                      </p>
                    )}

                    <div className="pt-2 flex gap-3">
                      <button
                        type="button"
                        onClick={() => setSection("home")}
                        className="px-4 py-2 rounded-full bg-gray-100 hover:bg-gray-200 text-xs font-semibold text-gray-800 cursor-pointer"
                      >
                        ← Back to Home
                      </button>
                      <button
                        type="button"
                        onClick={openMockSetup}
                        className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-bold text-white cursor-pointer"
                      >
                        Take a Mock Exam
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        </main>
      </div>

      <ExamSetupModal
        open={setupModalOpen}
        availableSubjects={subjects}
        initialField={user?.field ?? null}
        initialCombination={user?.subjectCombination ?? []}
        onClose={() => setSetupModalOpen(false)}
        onStart={(sel) => void handleStartConfiguredMock(sel)}
      />
      {authPromptModal}
    </div>
  );
}
