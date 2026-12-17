import React, { Suspense } from "react";
import { connection } from "next/server";
import { HomeDashboard } from "@/components/HomeDashboard";
import { type PreviewQuestion } from "@/components/Phase1Preview";
import { inspectDataDirectory } from "@/lib/data-importer";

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

  return (
    <HomeDashboard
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
