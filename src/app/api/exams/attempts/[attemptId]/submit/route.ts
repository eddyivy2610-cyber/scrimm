import { requireAuth } from "@/lib/auth-guard";
import { ExamError, getAttemptById, submitExamAttempt } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { enqueueRankedSubmission } from "@/lib/submission-queue";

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
      tabSwitchCount?: number;
    };

    const existing = await getAttemptById(attemptId);
    if (!existing || existing.userId !== auth.user.id) {
      return noStoreJson(
        { error: "Attempt not found.", code: "ATTEMPT_NOT_FOUND" },
        { status: 404 }
      );
    }

    // Queue ranked examination submissions for server preservation under thundering-herd load
    if (existing.mode === "ranked" && existing.status === "in_progress") {
      const queued = await enqueueRankedSubmission({
        attemptId,
        userId: auth.user.id,
        sessionToken: body.sessionToken,
        answers: body.answers,
        tabSwitchCount:
          typeof body.tabSwitchCount === "number"
            ? body.tabSwitchCount
            : undefined,
      });

      return noStoreJson(
        {
          queued: true,
          jobId: queued.job.id,
          queuePosition: queued.queuePosition,
          queuedAt: queued.job.queuedAt,
          attempt: {
            id: existing.id,
            mode: existing.mode,
            category: existing.category,
            subjects: existing.subjects,
            status: existing.status,
          },
          reviewAllowed: false,
        },
        { status: 202 }
      );
    }

    const result = await submitExamAttempt({
      attemptId,
      userId: auth.user.id,
      sessionToken: body.sessionToken,
      answers: body.answers,
      tabSwitchCount:
        typeof body.tabSwitchCount === "number"
          ? body.tabSwitchCount
          : undefined,
    });

    return noStoreJson({
      queued: false,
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
