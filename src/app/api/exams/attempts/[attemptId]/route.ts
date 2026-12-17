import { requireAuth } from "@/lib/auth-guard";
import { ExamError, getAttemptStateForUser } from "@/lib/exam-store";
import { noStoreJson } from "@/lib/security";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const auth = await requireAuth();
  if (!auth.user) return auth.response;

  try {
    const { attemptId } = await context.params;
    const state = await getAttemptStateForUser({
      attemptId,
      userId: auth.user.id,
    });

    return noStoreJson({
      attempt: {
        id: state.attempt.id,
        mode: state.attempt.mode,
        category: state.attempt.category,
        field: state.attempt.field,
        subjects: state.attempt.subjects,
        sitting: state.attempt.sitting,
        status: state.attempt.status,
        startedAt: state.attempt.startedAt,
        deadlineAt: state.attempt.deadlineAt,
        submittedAt: state.attempt.submittedAt,
        answers: state.attempt.answers,
        score: state.attempt.score,
        maxScore: state.attempt.maxScore,
        percentage: state.attempt.percentage,
        timeTakenSeconds: state.attempt.timeTakenSeconds,
        subjectBreakdown: state.attempt.subjectBreakdown,
        sessionToken:
          state.attempt.status === "in_progress"
            ? state.attempt.activeSessionToken
            : undefined,
      },
      questions: state.questions,
      remainingSeconds: state.remainingSeconds,
      reviewAllowed: state.reviewAllowed,
    });
  } catch (err) {
    if (err instanceof ExamError) {
      return noStoreJson({ error: err.message, code: err.code }, { status: err.status });
    }
    return noStoreJson(
      { error: "Unable to load examination attempt." },
      { status: 500 }
    );
  }
}
