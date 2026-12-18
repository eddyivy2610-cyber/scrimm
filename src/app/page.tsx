import React, { Suspense } from "react";
import { connection } from "next/server";
import type { GradedAttemptSummary } from "@/components/ExamResultView";
import { HomeDashboard } from "@/components/HomeDashboard";
import { type PreviewQuestion } from "@/components/Phase1Preview";
import { getAuthenticatedUser } from "@/lib/auth-guard";
import {
  canReviewAttempt,
  getHiddenRankedQuestionHashes,
  listUserAttempts,
} from "@/lib/exam-store";
import { queryLeaderboard } from "@/lib/leaderboard";
import { getPracticeQuestions } from "@/lib/question-bank";

async function DashboardLoader() {
  await connection();
  const [initialUser, hiddenHashes] = await Promise.all([
    getAuthenticatedUser(),
    getHiddenRankedQuestionHashes(),
  ]);

  const [bank, leaderboard, rawAttempts] = await Promise.all([
    getPracticeQuestions({ excludeHashes: hiddenHashes }),
    queryLeaderboard({
      board: "personal_best",
      category: "full_mock",
      period: "weekly",
      viewerUserId: initialUser?.id ?? null,
      limit: 5,
    }),
    initialUser ? listUserAttempts(initialUser.id) : Promise.resolve([]),
  ]);

  const initialAttempts: GradedAttemptSummary[] = await Promise.all(
    rawAttempts.map(async (a) => ({
      id: a.id,
      mode: a.mode,
      category: a.category,
      subjects: a.subjects,
      status: a.status,
      score: a.score,
      maxScore: a.maxScore,
      percentage: a.percentage,
      timeTakenSeconds: a.timeTakenSeconds,
      subjectBreakdown: a.subjectBreakdown,
      submittedAt: a.submittedAt,
      reviewAllowed: await canReviewAttempt(a),
    }))
  );

  const questionsBySubject: Record<string, PreviewQuestion[]> = {};
  for (const subj of bank.subjects) {
    questionsBySubject[subj] = [];
  }
  for (const q of bank.questions) {
    if (!questionsBySubject[q.subject]) {
      questionsBySubject[q.subject] = [];
    }
    questionsBySubject[q.subject].push(q);
  }

  return (
    <HomeDashboard
      initialUser={initialUser}
      initialAttempts={initialAttempts}
      initialTopEntries={leaderboard.entries}
      initialCurrentUserRank={leaderboard.currentUserEntry}
      questionsBySubject={questionsBySubject}
      subjects={bank.subjects}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f6f8] flex items-center justify-center text-sm text-gray-600">
          Loading Scrimm Educational...
        </div>
      }
    >
      <DashboardLoader />
    </Suspense>
  );
}
