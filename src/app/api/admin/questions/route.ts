import { connection } from "next/server";
import {
  createQuestionForAdmin,
  listQuestionsForAdmin,
  type QuestionDifficulty,
} from "@/lib/admin-questions";
import { requireAdminPermission } from "@/lib/auth-guard";
import {
  importDataDirectory,
  inspectDataDirectory,
} from "@/lib/data-importer";
import { appendAuditLog } from "@/lib/exam-store";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import type { OptionKey } from "@/models/Question";

export async function GET(request: Request) {
  await connection();
  const auth = await requireAdminPermission("manage_questions");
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
 * Supports manual question creation (`action: "create"`) or repeatable `/data` import.
 */
export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdminPermission("manage_questions");
  if (auth.response) return auth.response;

  let body: {
    action?: "create" | "import";
    subject?: string;
    year?: number;
    topic?: string;
    difficulty?: QuestionDifficulty;
    instruction?: string;
    prompt?: string;
    imageUrl?: string | null;
    options?: Record<OptionKey, string>;
    correctOption?: OptionKey;
    explanation?: string;
  } = {};
  try {
    const raw = await request.text();
    if (raw.trim()) body = JSON.parse(raw) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (body.action === "create") {
    try {
      const created = await createQuestionForAdmin({
        adminId: auth.user.id,
        subject: String(body.subject ?? ""),
        year: Number(body.year) || new Date().getFullYear(),
        topic: body.topic,
        difficulty: body.difficulty,
        instruction: body.instruction,
        prompt: String(body.prompt ?? ""),
        imageUrl: body.imageUrl ?? null,
        options: body.options ?? { A: "", B: "", C: "", D: "" },
        correctOption: body.correctOption ?? "A",
        explanation: body.explanation,
      });
      return noStoreJson({ question: created }, { status: 201 });
    } catch (err) {
      return noStoreJson(
        { error: err instanceof Error ? err.message : "Failed to create question." },
        { status: 400 }
      );
    }
  }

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
