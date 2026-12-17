import { NextResponse } from "next/server";
import { getSessionPayload } from "@/lib/auth";
import {
  findUserById,
  updateUserProfile,
  type StudyField,
} from "@/lib/user-store";

export async function GET() {
  const session = await getSessionPayload();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const user = await findUserById(session.userId);
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  return NextResponse.json({ user });
}

export async function PATCH(request: Request) {
  const session = await getSessionPayload();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      displayName?: string;
      phone?: string;
      field?: StudyField | null;
      subjectCombination?: string[];
      targetScore?: number | null;
      leaderboardOptOut?: boolean;
    };

    const updates: Parameters<typeof updateUserProfile>[1] = {};

    if (typeof body.displayName === "string") {
      const trimmed = body.displayName.trim();
      if (!trimmed) {
        return NextResponse.json(
          { error: "Display name cannot be empty." },
          { status: 400 }
        );
      }
      updates.displayName = trimmed;
    }

    if (typeof body.phone === "string") {
      updates.phone = body.phone.trim();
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
          return NextResponse.json(
            { error: "Use of English is compulsory in a UTME combination." },
            { status: 400 }
          );
        }
        if (cleaned.length > 4) {
          return NextResponse.json(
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
          return NextResponse.json(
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

    const updated = await updateUserProfile(session.userId, updates);
    if (!updated) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ user: updated });
  } catch {
    return NextResponse.json(
      { error: "Unable to update profile." },
      { status: 500 }
    );
  }
}
