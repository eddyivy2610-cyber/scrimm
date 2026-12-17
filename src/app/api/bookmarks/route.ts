import { NextResponse } from "next/server";
import { getSessionPayload } from "@/lib/auth";
import { toggleUserBookmark } from "@/lib/user-store";

export async function POST(request: Request) {
  const session = await getSessionPayload();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { questionKey?: string };
    const questionKey =
      typeof body.questionKey === "string" ? body.questionKey.trim() : "";

    if (!questionKey) {
      return NextResponse.json(
        { error: "questionKey is required." },
        { status: 400 }
      );
    }

    const bookmarks = await toggleUserBookmark(session.userId, questionKey);
    if (!bookmarks) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ bookmarkedQuestionIds: bookmarks });
  } catch {
    return NextResponse.json(
      { error: "Unable to update bookmark." },
      { status: 500 }
    );
  }
}
