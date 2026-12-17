import { connection } from "next/server";
import { getAuthenticatedUser, requireAuth } from "@/lib/auth-guard";
import { getNotificationsForViewer } from "@/lib/notifications";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { markNotificationsReadForUser } from "@/lib/user-store";

export async function GET() {
  await connection();
  const user = await getAuthenticatedUser();
  const payload = await getNotificationsForViewer(user?.id ?? null);
  return noStoreJson(payload);
}

export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAuth();
  if (auth.response) return auth.response;

  let body: {
    action?: "mark_read" | "mark_all_read";
    notificationId?: string;
    notificationIds?: string[];
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const idsToMark =
    body.action === "mark_all_read"
      ? Array.isArray(body.notificationIds)
        ? body.notificationIds
        : []
      : body.notificationId
        ? [body.notificationId]
        : [];

  if (idsToMark.length === 0) {
    return noStoreJson(
      { error: "At least one notificationId is required." },
      { status: 400 }
    );
  }

  await markNotificationsReadForUser(auth.user.id, idsToMark);
  const updated = await getNotificationsForViewer(auth.user.id);
  return noStoreJson(updated);
}
