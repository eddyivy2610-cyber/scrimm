import { requireAuth } from "@/lib/auth-guard";
import { autosaveAttemptAnswers, ExamError } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const auth = await requireAuth();
  if (!auth.user) return auth.response;

  try {
    const { attemptId } = await context.params;
    const body = (await request.json()) as {
      sessionToken?: string;
      answers?: Record<string, unknown>;
      tabSwitchCount?: number;
    };

    if (!body.sessionToken || typeof body.sessionToken !== "string") {
      return noStoreJson(
        { error: "Active session token is required." },
        { status: 400 }
      );
    }

    const result = await autosaveAttemptAnswers({
      attemptId,
      userId: auth.user.id,
      sessionToken: body.sessionToken,
      answers: body.answers ?? {},
      tabSwitchCount:
        typeof body.tabSwitchCount === "number"
          ? body.tabSwitchCount
          : undefined,
    });

    return noStoreJson({
      status: result.attempt.status,
      remainingSeconds: result.remainingSeconds,
      autoSubmitted: result.autoSubmitted,
      ...(result.autoSubmitted
        ? {
            score: result.attempt.score,
            maxScore: result.attempt.maxScore,
            percentage: result.attempt.percentage,
            subjectBreakdown: result.attempt.subjectBreakdown,
          }
        : {}),
    });
  } catch (err) {
    if (err instanceof ExamError) {
      return noStoreJson({ error: err.message, code: err.code }, { status: err.status });
    }
    return noStoreJson(
      { error: "Unable to autosave answers." },
      { status: 500 }
    );
  }
}
