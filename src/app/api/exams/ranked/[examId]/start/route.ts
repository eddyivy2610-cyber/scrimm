import { requireAuth } from "@/lib/auth-guard";
import { ExamError, startRankedExamAttempt } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import type { SittingType } from "@/models/ExamWindow";

export async function POST(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const auth = await requireAuth();
  if (!auth.user) return auth.response;

  try {
    const { examId } = await context.params;
    const body = (await request.json()) as {
      sitting?: SittingType;
      sessionToken?: string;
      selectedSubjects?: string[];
    };

    if (body.sitting !== "morning" && body.sitting !== "evening") {
      return noStoreJson(
        { error: "Valid sitting ('morning' or 'evening') is required." },
        { status: 400 }
      );
    }

    const result = await startRankedExamAttempt({
      userId: auth.user.id,
      rankedExamId: examId,
      sitting: body.sitting,
      sessionToken: body.sessionToken,
      selectedSubjects: Array.isArray(body.selectedSubjects)
        ? body.selectedSubjects
        : undefined,
    });

    return noStoreJson({
      attemptId: result.attempt.id,
      sessionToken: result.attempt.activeSessionToken,
      subjects: result.attempt.subjects,
      sitting: result.attempt.sitting,
      startedAt: result.attempt.startedAt,
      deadlineAt: result.attempt.deadlineAt,
      remainingSeconds: result.remainingSeconds,
      savedAnswers: result.attempt.answers,
      questions: result.questions,
      resumed: result.resumed,
    });
  } catch (err) {
    if (err instanceof ExamError) {
      return noStoreJson({ error: err.message, code: err.code }, { status: err.status });
    }
    return noStoreJson(
      { error: "Unable to start ranked examination." },
      { status: 500 }
    );
  }
}
