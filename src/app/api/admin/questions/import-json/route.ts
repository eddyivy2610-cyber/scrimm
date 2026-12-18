import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/auth-guard";
import {
  generateJsonTemplate,
  importQuestionsFromJson,
} from "@/lib/json-importer";
import { assertSameOrigin, noStoreJson } from "@/lib/security";

export const maxDuration = 60;

export async function GET() {
  const auth = await requireAdminPermission("manage_questions");
  if (auth.response) return auth.response;

  const json = generateJsonTemplate();
  return new NextResponse(json, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="scrimm-questions-template.json"',
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdminPermission("manage_questions");
  if (auth.response) return auth.response;

  let body: {
    jsonText?: unknown;
    defaultSubject?: unknown;
    skipNovels?: unknown;
    dryRun?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const jsonText = typeof body.jsonText === "string" ? body.jsonText : "";
  if (!jsonText.trim()) {
    return noStoreJson(
      { error: "JSON or JSONL content (jsonText) is required." },
      { status: 400 }
    );
  }

  if (jsonText.length > 15 * 1024 * 1024) {
    return noStoreJson(
      {
        error:
          "JSON payload too large (max 15 MB per batch). Split by year range.",
      },
      { status: 413 }
    );
  }

  try {
    const report = await importQuestionsFromJson({
      jsonText,
      adminId: auth.user.id,
      defaultSubject:
        typeof body.defaultSubject === "string"
          ? body.defaultSubject
          : undefined,
      skipNovels: body.skipNovels !== false,
      dryRun: Boolean(body.dryRun),
    });

    return noStoreJson({ report });
  } catch (err) {
    console.error("[import-json] failed:", err);
    return noStoreJson(
      {
        error:
          err instanceof Error
            ? `JSON import failed: ${err.message}`
            : "JSON import failed due to a server error.",
      },
      { status: 400 }
    );
  }
}
