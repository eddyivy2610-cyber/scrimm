import { requireAuth } from "@/lib/auth-guard";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { toggleUserBookmark } from "@/lib/user-store";

export async function POST(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const auth = await requireAuth();
  if (!auth.user) return auth.response;

  try {
    const body = (await request.json()) as { questionKey?: string };
    const questionKey =
      typeof body.questionKey === "string" ? body.questionKey.trim() : "";

    if (!questionKey) {
      return noStoreJson(
        { error: "questionKey is required." },
        { status: 400 }
      );
    }

    const bookmarks = await toggleUserBookmark(auth.user.id, questionKey);
    if (!bookmarks) {
      return noStoreJson({ error: "User not found" }, { status: 404 });
    }

    return noStoreJson({ bookmarkedQuestionIds: bookmarks });
  } catch {
    return noStoreJson(
      { error: "Unable to update bookmark." },
      { status: 500 }
    );
  }
}
