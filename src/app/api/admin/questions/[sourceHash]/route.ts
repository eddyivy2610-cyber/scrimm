import {
  updateQuestionForAdmin,
  type QuestionDifficulty,
} from "@/lib/admin-questions";
import { requireAdminPermission } from "@/lib/auth-guard";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import type { OptionKey } from "@/models/Question";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ sourceHash: string }> }
) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdminPermission("manage_questions");
  if (auth.response) return auth.response;

  const { sourceHash } = await context.params;
  let body: {
    prompt?: string;
    instruction?: string;
    topic?: string;
    difficulty?: QuestionDifficulty;
    imageUrl?: string | null;
    options?: Partial<Record<OptionKey, string>>;
    correctOption?: OptionKey;
    explanation?: string;
    isActive?: boolean;
    reason?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  try {
    const updated = await updateQuestionForAdmin({
      sourceHash,
      adminId: auth.user.id,
      reason: body.reason,
      patch: {
        prompt: body.prompt,
        instruction: body.instruction,
        topic: body.topic,
        difficulty: body.difficulty,
        imageUrl: body.imageUrl,
        options: body.options,
        correctOption: body.correctOption,
        explanation: body.explanation,
        isActive: body.isActive,
      },
    });
    if (!updated) {
      return noStoreJson({ error: "Question not found." }, { status: 404 });
    }
    return noStoreJson({ question: updated });
  } catch (err) {
    return noStoreJson(
      { error: err instanceof Error ? err.message : "Failed to update question." },
      { status: 400 }
    );
  }
}
