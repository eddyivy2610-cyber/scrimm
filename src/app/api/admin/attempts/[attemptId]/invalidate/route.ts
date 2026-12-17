import { requireAdmin } from "@/lib/auth-guard";
import { ExamError, invalidateExamAttempt } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";

export async function POST(
  request: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { attemptId } = await context.params;
  let body: { reason?: string };
  try {
    body = (await request.json()) as { reason?: string };
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  try {
    const result = await invalidateExamAttempt({
      attemptId,
      adminId: auth.user.id,
      adminRole: auth.user.role,
      reason: String(body.reason ?? ""),
    });
    return noStoreJson(result);
  } catch (err) {
    if (err instanceof ExamError) {
      return noStoreJson(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return noStoreJson(
      { error: "Unable to invalidate attempt." },
      { status: 500 }
    );
  }
}
