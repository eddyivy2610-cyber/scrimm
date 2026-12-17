import { connection } from "next/server";
import { listQuestionsForAdmin } from "@/lib/admin-questions";
import { requireAdmin } from "@/lib/auth-guard";
import {
  importDataDirectory,
  inspectDataDirectory,
} from "@/lib/data-importer";
import { appendAuditLog } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";

export async function GET(request: Request) {
  await connection();
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { searchParams } = new URL(request.url);
  const subject = searchParams.get("subject") ?? "all";
  const yearParam = searchParams.get("year") ?? "all";
  const statusParam = searchParams.get("status") ?? "all";
  const search = searchParams.get("search") ?? "";
  const limit = Math.min(200, Math.max(10, Number(searchParams.get("limit")) || 60));

  const year = yearParam === "all" ? "all" : Number(yearParam);
  const status =
    statusParam === "active" ||
    statusParam === "disabled" ||
    statusParam === "flagged"
      ? statusParam
      : "all";

  const data = await listQuestionsForAdmin({
    subject,
    year: Number.isNaN(year) ? "all" : year,
    status,
    search,
    limit,
  });

  return noStoreJson(data);
}

/**
 * Triggers repeatable `/data` inspection or MongoDB Atlas import from Scrimm Admin.
 */
export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  if (process.env.MONGODB_URI?.trim()) {
    const result = await importDataDirectory();
    await appendAuditLog({
      adminId: auth.user.id,
      action: "IMPORT_DATA_DIRECTORY",
      targetType: "ImportBatch",
      targetId: "/data",
      reason: "Triggered repeatable /data import from Scrimm Admin",
      after: {
        inserted: result.inserted,
        updated: result.updated,
        skipped: result.skipped,
      },
    });
    return noStoreJson({ mode: "mongodb", result });
  }

  const report = inspectDataDirectory();
  await appendAuditLog({
    adminId: auth.user.id,
    action: "INSPECT_DATA_DIRECTORY",
    targetType: "DataDirectory",
    targetId: "/data",
    reason: "Inspected local /data bank (MONGODB_URI not configured)",
    after: {
      totalValid: report.validQuestions.length,
      totalPassages: report.passages.length,
      issues: report.issues.length,
    },
  });

  return noStoreJson({
    mode: "local_inspect",
    summary: {
      filesScanned: report.totalFiles,
      validQuestions: report.validQuestions.length,
      validPassages: report.passages.length,
      issuesCount: report.issues.length,
    },
  });
}
