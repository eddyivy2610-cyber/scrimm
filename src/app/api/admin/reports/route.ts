import { connection } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import {
  listSupportReports,
  updateSupportReportStatus,
} from "@/lib/support-store";
import type { SupportReportStatus } from "@/models/SupportReport";

export async function GET(request: Request) {
  await connection();
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { searchParams } = new URL(request.url);
  const rawStatus = searchParams.get("status") ?? "all";
  const status: SupportReportStatus | "all" =
    rawStatus === "open" ||
    rawStatus === "resolved" ||
    rawStatus === "dismissed"
      ? rawStatus
      : "all";

  const reports = await listSupportReports(status, 120);
  return noStoreJson({ reports });
}

export async function PATCH(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  let body: {
    id?: string;
    status?: "resolved" | "dismissed";
    adminNote?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (
    !body.id ||
    (body.status !== "resolved" && body.status !== "dismissed")
  ) {
    return noStoreJson(
      { error: "Valid report id and status ('resolved' or 'dismissed') required." },
      { status: 400 }
    );
  }

  const updated = await updateSupportReportStatus({
    id: body.id,
    status: body.status,
    adminId: auth.user.id,
    adminNote: body.adminNote,
  });

  if (!updated) {
    return noStoreJson({ error: "Report not found." }, { status: 404 });
  }

  return noStoreJson({ report: updated });
}
