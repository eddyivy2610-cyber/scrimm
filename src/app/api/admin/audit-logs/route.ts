import { connection } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { listAuditLogs } from "@/lib/exam-store";
import { noStoreJson } from "@/lib/security";

export async function GET() {
  await connection();
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const logs = await listAuditLogs(120);
  return noStoreJson({ logs });
}
