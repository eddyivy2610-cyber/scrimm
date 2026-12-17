import { requireAdmin } from "@/lib/auth-guard";
import {
  appendAuditLog,
  getRankedExamById,
  updateRankedExamStatus,
} from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import {
  RANKED_EXAM_STATUSES,
  type RankedExamStatus,
} from "@/models/RankedExam";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ examId: string }> }
) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { examId } = await context.params;
  let body: { status?: RankedExamStatus; reason?: string };
  try {
    body = (await request.json()) as { status?: RankedExamStatus; reason?: string };
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!body.status || !RANKED_EXAM_STATUSES.includes(body.status)) {
    return noStoreJson(
      { error: `Status must be one of: ${RANKED_EXAM_STATUSES.join(", ")}.` },
      { status: 400 }
    );
  }

  const before = await getRankedExamById(examId);
  if (!before) {
    return noStoreJson({ error: "Ranked examination not found." }, { status: 404 });
  }

  const updated = await updateRankedExamStatus(examId, body.status);
  if (!updated) {
    return noStoreJson({ error: "Ranked examination not found." }, { status: 404 });
  }

  await appendAuditLog({
    adminId: auth.user.id,
    action: "UPDATE_RANKED_EXAM_STATUS",
    targetType: "RankedExam",
    targetId: examId,
    reason: body.reason?.trim() || `Changed status from ${before.status} to ${updated.status}`,
    before: { status: before.status },
    after: { status: updated.status },
  });

  return noStoreJson({ exam: updated });
}
