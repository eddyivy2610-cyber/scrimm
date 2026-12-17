import { connection } from "next/server";
import { updateQuestionForAdmin } from "@/lib/admin-questions";
import { listQuestionFlags, resolveQuestionFlag } from "@/lib/ai-explain";
import { requireAdmin } from "@/lib/auth-guard";
import { appendAuditLog } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { OPTION_KEYS, type OptionKey } from "@/models/Question";
import type { FlagStatus } from "@/models/QuestionFlag";

export async function GET(request: Request) {
  await connection();
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { searchParams } = new URL(request.url);
  const statusParam = searchParams.get("status");
  const status: FlagStatus | undefined =
    statusParam === "open" ||
    statusParam === "resolved" ||
    statusParam === "dismissed"
      ? statusParam
      : undefined;

  const flags = await listQuestionFlags(status);
  return noStoreJson({ flags });
}

export async function PATCH(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  let body: {
    flagId?: string;
    status?: "resolved" | "dismissed";
    resolutionNote?: string;
    applyOption?: OptionKey | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (
    !body.flagId ||
    (body.status !== "resolved" && body.status !== "dismissed")
  ) {
    return noStoreJson(
      { error: "flagId and status ('resolved' or 'dismissed') are required." },
      { status: 400 }
    );
  }

  const resolved = await resolveQuestionFlag({
    flagId: body.flagId,
    adminId: auth.user.id,
    status: body.status,
    resolutionNote: body.resolutionNote ?? "",
  });

  if (!resolved) {
    return noStoreJson({ error: "Flag not found." }, { status: 404 });
  }

  if (
    body.applyOption &&
    OPTION_KEYS.includes(body.applyOption) &&
    body.status === "resolved"
  ) {
    await updateQuestionForAdmin({
      sourceHash: resolved.sourceHash,
      adminId: auth.user.id,
      reason: `Applied AI-reviewed answer (${body.applyOption}): ${body.resolutionNote ?? ""}`,
      patch: { correctOption: body.applyOption },
    });
  }

  await appendAuditLog({
    adminId: auth.user.id,
    action: "RESOLVE_AI_FLAG",
    targetType: "QuestionFlag",
    targetId: resolved.id,
    reason: body.resolutionNote?.trim() || `Marked flag as ${resolved.status}`,
    after: {
      status: resolved.status,
      appliedOption: body.applyOption ?? null,
    },
  });

  return noStoreJson({ flag: resolved });
}
