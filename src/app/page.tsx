import React, { Suspense } from "react";
import { connection } from "next/server";
import { HomeDashboard } from "@/components/HomeDashboard";
import {
  type PreviewInspectionSummary,
  type PreviewQuestion,
} from "@/components/Phase1Preview";
import { inspectDataDirectory } from "@/lib/data-importer";
import { connectDB } from "@/lib/db";
import { Question } from "@/models/Question";

async function DashboardLoader() {
  await connection();
  const report = inspectDataDirectory();

  const passageByKey = new Map(
    report.passages.map((p) => [p.sourceKey, p])
  );

  const questionsBySubject: Record<string, PreviewQuestion[]> = {};
  for (const q of report.validQuestions) {
    if (!questionsBySubject[q.subject]) {
      questionsBySubject[q.subject] = [];
    }
    const passage = q.passageSourceKey
      ? passageByKey.get(q.passageSourceKey)
      : undefined;

    questionsBySubject[q.subject].push({
      sourceHash: q.sourceHash,
      sourceId: q.sourceId,
      subject: q.subject,
      year: q.year,
      topic: q.topic,
      questionType: q.questionType,
      passageTitle: passage?.title,
      passageBody: passage?.body,
      instruction: q.instruction,
      prompt: q.prompt,
      imageUrl: q.imageUrl,
      options: q.options,
    });
  }

  const subjects = Object.keys(questionsBySubject);

  let dbConfigured = false;
  let dbQuestionCount: number | null = null;
  if (process.env.MONGODB_URI) {
    try {
      await connectDB();
      dbConfigured = true;
      dbQuestionCount = await Question.countDocuments();
    } catch {
      dbConfigured = false;
      dbQuestionCount = null;
    }
  }

  const summary: PreviewInspectionSummary = {
    totalFiles: report.totalFiles,
    totalScanned: report.totalScanned,
    validCount: report.validCount,
    errorCount: report.errorCount,
    warningCount: report.warningCount,
    passageCount: report.passages.length,
    dbConfigured,
    dbQuestionCount,
    bySubject: report.bySubject,
    issues: report.issues,
  };

  return (
    <HomeDashboard
      summary={summary}
      questionsBySubject={questionsBySubject}
      subjects={subjects}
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
