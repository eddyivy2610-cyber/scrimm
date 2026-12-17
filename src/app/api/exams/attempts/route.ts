import { requireAuth } from "@/lib/auth-guard";
import { canReviewAttempt, listUserAttempts } from "@/lib/exam-store";
import { noStoreJson } from "@/lib/security";

export async function GET() {
  const auth = await requireAuth();
  if (!auth.user) return auth.response;

  const attempts = await listUserAttempts(auth.user.id);
  const enriched = await Promise.all(
    attempts.map(async (a) => ({
      id: a.id,
      mode: a.mode,
      category: a.category,
      field: a.field,
      subjects: a.subjects,
      sitting: a.sitting,
      status: a.status,
      startedAt: a.startedAt,
      deadlineAt: a.deadlineAt,
      submittedAt: a.submittedAt,
      score: a.score,
      maxScore: a.maxScore,
      percentage: a.percentage,
      timeTakenSeconds: a.timeTakenSeconds,
      subjectBreakdown: a.subjectBreakdown,
      reviewAllowed: await canReviewAttempt(a),
    }))
  );

  return noStoreJson({ attempts: enriched });
}
