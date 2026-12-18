import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/auth-guard";
import {
  generateCsvTemplate,
  importQuestionsFromCsv,
} from "@/lib/csv-importer";
import { assertSameOrigin, noStoreJson } from "@/lib/security";

export const maxDuration = 60;

export async function GET() {
  const auth = await requireAdminPermission("manage_questions");
  if (auth.response) return auth.response;

  const csv = generateCsvTemplate();
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="scrimm-questions-template.csv"',
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdminPermission("manage_questions");
  if (auth.response) return auth.response;

  let body: { csvText?: unknown; dryRun?: unknown };
  try {
    body = (await request.json()) as { csvText?: unknown; dryRun?: unknown };
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const csvText = typeof body.csvText === "string" ? body.csvText : "";
  if (!csvText.trim()) {
    return noStoreJson(
      { error: "CSV content (csvText) is required." },
      { status: 400 }
    );
  }

  // Guard against accidental huge payloads (> 10 MB)
  if (csvText.length > 10 * 1024 * 1024) {
    return noStoreJson(
      { error: "CSV payload too large (max 10 MB per batch). Split by year range." },
      { status: 413 }
    );
  }

  try {
    const report = await importQuestionsFromCsv({
      csvText,
      adminId: auth.user.id,
      dryRun: Boolean(body.dryRun),
    });

    return noStoreJson({ report });
  } catch (err) {
    console.error("[import-csv] failed:", err);
    return noStoreJson(
      {
        error:
          err instanceof Error
            ? `CSV import failed: ${err.message}`
            : "CSV import failed due to a server error.",
      },
      { status: 500 }
    );
  }
}
