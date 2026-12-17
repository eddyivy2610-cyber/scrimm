import { connection } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-guard";
import {
  listRankedExamsWithWindows,
  listUserAttempts,
} from "@/lib/exam-store";
import { noStoreJson } from "@/lib/security";

export async function GET() {
  await connection();
  const [exams, user] = await Promise.all([
    listRankedExamsWithWindows(),
    getAuthenticatedUser(),
  ]);

  const userAttempts = user ? await listUserAttempts(user.id) : [];
  const officialByExam = new Map(
    userAttempts
      .filter((a) => a.isOfficial && a.rankedExamId)
      .map((a) => [a.rankedExamId!, a])
  );

  return noStoreJson({
    exams: exams.map(({ exam, windows }) => {
      const myAttempt = officialByExam.get(exam.id) ?? null;
      return {
        id: exam.id,
        title: exam.title,
        description: exam.description,
        category: exam.category,
        subject: exam.subject,
        subjects: exam.subjects,
        totalQuestions: exam.totalQuestions,
        durationMinutes: exam.durationMinutes,
        totalMarks: exam.totalMarks,
        status: exam.status,
        openAt: exam.openAt,
        closeAt: exam.closeAt,
        windows,
        myAttempt: myAttempt
          ? {
              id: myAttempt.id,
              sitting: myAttempt.sitting,
              status: myAttempt.status,
              score: myAttempt.score,
              maxScore: myAttempt.maxScore,
              percentage: myAttempt.percentage,
            }
          : null,
      };
    }),
  });
}
