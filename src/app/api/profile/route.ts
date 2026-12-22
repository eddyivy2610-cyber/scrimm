import { requireAuth } from "@/lib/auth-guard";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { updateUserProfile, type StudyField } from "@/lib/user-store";
import { validateDisplayName } from "@/lib/validation";

export async function GET() {
  const auth = await requireAuth();
  if (!auth.user) return auth.response;
  return noStoreJson({ user: auth.user });
}

export async function PATCH(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const auth = await requireAuth();
  if (!auth.user) return auth.response;

  try {
    const body = (await request.json()) as {
      displayName?: string;
      phone?: string;
      field?: StudyField | null;
      subjectCombination?: string[];
      targetScore?: number | null;
      leaderboardOptOut?: boolean;
      emailUpdatesConsent?: boolean;
      emailUpdatesPrompted?: boolean;
    };

    const updates: Parameters<typeof updateUserProfile>[1] = {};

    if (typeof body.displayName === "string") {
      const trimmed = body.displayName.trim();
      const check = validateDisplayName(trimmed);
      if (!check.valid) {
        return noStoreJson({ error: check.error }, { status: 400 });
      }
      updates.displayName = trimmed;
    }

    if (typeof body.phone === "string") {
      updates.phone = body.phone.trim().slice(0, 30);
    }

    if (
      body.field === "science" ||
      body.field === "arts" ||
      body.field === "commercial" ||
      body.field === null
    ) {
      updates.field = body.field;
    }

    if (Array.isArray(body.subjectCombination)) {
      const cleaned = [
        ...new Set(
          body.subjectCombination
            .map((s) => (typeof s === "string" ? s.trim() : ""))
            .filter(Boolean)
        ),
      ];
      if (cleaned.length > 0) {
        if (!cleaned.includes("English")) {
          return noStoreJson(
            { error: "Use of English is compulsory in a UTME combination." },
            { status: 400 }
          );
        }
        if (cleaned.length > 4) {
          return noStoreJson(
            { error: "Select at most 4 subjects (English + 3)." },
            { status: 400 }
          );
        }
      }
      updates.subjectCombination = cleaned;
    }

    if (body.targetScore !== undefined) {
      if (body.targetScore === null) {
        updates.targetScore = null;
      } else {
        const num = Number(body.targetScore);
        if (!Number.isFinite(num) || num < 0 || num > 400) {
          return noStoreJson(
            { error: "Target score must be between 0 and 400." },
            { status: 400 }
          );
        }
        updates.targetScore = Math.round(num);
      }
    }

    if (typeof body.leaderboardOptOut === "boolean") {
      updates.leaderboardOptOut = body.leaderboardOptOut;
    }

    if (typeof body.emailUpdatesConsent === "boolean") {
      updates.emailUpdatesConsent = body.emailUpdatesConsent;
      updates.emailUpdatesPromptedAt = new Date();
    } else if (body.emailUpdatesPrompted === true) {
      updates.emailUpdatesPromptedAt = new Date();
    }

    const updated = await updateUserProfile(auth.user.id, updates);
    if (!updated) {
      return noStoreJson({ error: "User not found" }, { status: 404 });
    }

    return noStoreJson({ user: updated });
  } catch {
    return noStoreJson(
      { error: "Unable to update profile." },
      { status: 500 }
    );
  }
}
