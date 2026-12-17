import React, { Suspense } from "react";
import { connection } from "next/server";
import { HomeDashboard } from "@/components/HomeDashboard";
import { type PreviewQuestion } from "@/components/Phase1Preview";
import { getSessionPayload } from "@/lib/auth";
import { getPracticeQuestions } from "@/lib/question-bank";
import { findUserById } from "@/lib/user-store";

async function DashboardLoader() {
  await connection();
  const [session, bank] = await Promise.all([
    getSessionPayload(),
    getPracticeQuestions(),
  ]);

  const initialUser = session ? await findUserById(session.userId) : null;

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
          Loading scrimm edu...
        </div>
      }
    >
      <DashboardLoader />
    </Suspense>
  );
}
