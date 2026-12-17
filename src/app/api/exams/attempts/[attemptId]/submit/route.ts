import { requireAuth } from "@/lib/auth-guard";
import { ExamError, submitExamAttempt } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const auth = await requireAuth();
  if (!auth.user) return auth.response;

  try {
    const { attemptId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      sessionToken?: string;
      answers?: Record<string, unknown>;
    };

    const result = await submitExamAttempt({
      attemptId,
      userId: auth.user.id,
      sessionToken: body.sessionToken,
      answers: body.answers,
    });

    return noStoreJson({
      attempt: {
        id: result.attempt.id,
        mode: result.attempt.mode,
        category: result.attempt.category,
        subjects: result.attempt.subjects,
        status: result.attempt.status,
        score: result.attempt.score,
        maxScore: result.attempt.maxScore,
        percentage: result.attempt.percentage,
        timeTakenSeconds: result.attempt.timeTakenSeconds,
        subjectBreakdown: result.attempt.subjectBreakdown,
        submittedAt: result.attempt.submittedAt,
      },
      reviewAllowed: result.reviewAllowed,
    });
  } catch (err) {
    if (err instanceof ExamError) {
      return noStoreJson({ error: err.message, code: err.code }, { status: err.status });
    }
    return noStoreJson(
      { error: "Unable to submit examination." },
      { status: 500 }
    );
  }
}
