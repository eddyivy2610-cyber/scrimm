import { requireAuth } from "@/lib/auth-guard";
import { cancelExamAttempt, ExamError } from "@/lib/exam-store";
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
    let body: Record<string, unknown> = {};
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }

    const sessionToken =
      typeof body.sessionToken === "string" ? body.sessionToken : undefined;

    const { attempt } = await cancelExamAttempt({
      attemptId,
      userId: auth.user.id,
      sessionToken,
    });

    return noStoreJson({
      ok: true,
      attemptId: attempt.id,
      status: attempt.status,
    });
  } catch (err) {
    if (err instanceof ExamError) {
      return noStoreJson(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return noStoreJson(
      { error: "Unable to cancel examination attempt." },
      { status: 500 }
    );
  }
}
