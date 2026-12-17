import { requireAuth } from "@/lib/auth-guard";
import { ExamError, startMockExamAttempt } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import type { StudyField } from "@/lib/user-store";

export async function POST(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const auth = await requireAuth();
  if (!auth.user) return auth.response;

  try {
    const body = (await request.json()) as {
      field?: StudyField | null;
      subjects?: string[];
    };

    const subjects = Array.isArray(body.subjects)
      ? body.subjects.filter((s): s is string => typeof s === "string")
      : auth.user.subjectCombination;

    const field: StudyField | null =
      body.field === "science" ||
      body.field === "arts" ||
      body.field === "commercial"
        ? body.field
        : auth.user.field;

    const result = await startMockExamAttempt({
      userId: auth.user.id,
      field,
      subjects,
    });

    return noStoreJson({
      attemptId: result.attempt.id,
      sessionToken: result.attempt.activeSessionToken,
      subjects: result.attempt.subjects,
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
      { error: "Unable to start mock exam right now." },
      { status: 500 }
    );
  }
}
