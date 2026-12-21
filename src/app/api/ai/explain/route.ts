import { NextResponse } from "next/server";
import {
  AiExplainError,
  prepareAiExplanationStream,
  verifyExplainAccess,
} from "@/lib/ai-explain";
import { requireAuth } from "@/lib/auth-guard";
import { getAttemptById } from "@/lib/exam-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { OPTION_KEYS, type OptionKey } from "@/models/Question";

const AI_RATE_LIMIT_MAX = 20;
const AI_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;

export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAuth();
  if (auth.response) return auth.response;

  const limit = await checkRateLimit(`ai:explain:${auth.user.id}`, {
    limit: AI_RATE_LIMIT_MAX,
    windowMs: AI_RATE_LIMIT_WINDOW_SECONDS * 1000,
  });

  if (!limit.allowed) {
    const res = noStoreJson(
      {
        error: `Too many AI explanation requests. Please wait ${limit.retryAfterSeconds}s and try again.`,
        code: "RATE_LIMITED",
      },
      { status: 429 }
    );
    res.headers.set("Retry-After", String(limit.retryAfterSeconds));
    return res;
  }

  let body: {
    sourceHash?: unknown;
    context?: unknown;
    attemptId?: unknown;
    selectedOption?: unknown;
    mode?: unknown;
  };
  try {
    body = (await request.json()) as {
      sourceHash?: unknown;
      context?: unknown;
      attemptId?: unknown;
      selectedOption?: unknown;
      mode?: unknown;
    };
  } catch {
    return noStoreJson({ error: "Invalid request payload." }, { status: 400 });
  }

  const sourceHash =
    typeof body.sourceHash === "string" ? body.sourceHash.trim() : "";
  const context = body.context;
  const mode = body.mode === "simplify" ? "simplify" : "standard";
  const attemptId =
    typeof body.attemptId === "string" && body.attemptId.trim()
      ? body.attemptId.trim()
      : null;
  const rawSelected =
    typeof body.selectedOption === "string"
      ? body.selectedOption.trim().toUpperCase()
      : "";
  let selectedOption: OptionKey | null = OPTION_KEYS.includes(
    rawSelected as OptionKey
  )
    ? (rawSelected as OptionKey)
    : null;

  if (!sourceHash) {
    return noStoreJson(
      { error: "Question identifier (sourceHash) is required." },
      { status: 400 }
    );
  }
  if (context !== "practice" && context !== "review" && context !== "mock") {
    return noStoreJson(
      { error: "Valid context ('practice' or 'review') is required." },
      { status: 400 }
    );
  }

  try {
    const question = await verifyExplainAccess({
      userId: auth.user.id,
      sourceHash,
      context,
      attemptId,
    });

    if (!selectedOption && attemptId) {
      const attempt = await getAttemptById(attemptId);
      const fromAttempt = attempt?.answers[sourceHash];
      if (fromAttempt && OPTION_KEYS.includes(fromAttempt)) {
        selectedOption = fromAttempt;
      }
    }

    const prepared = await prepareAiExplanationStream({
      question,
      userId: auth.user.id,
      selectedOption,
      mode,
      signal: request.signal,
    });

    const headers = new Headers({
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-AI-Cache": prepared.cacheHit ? "HIT" : "MISS",
      "X-AI-Model": prepared.model,
      "X-RateLimit-Remaining": String(limit.remaining),
    });

    if (prepared.disagreesWithStored !== null) {
      headers.set("X-AI-Flagged", prepared.disagreesWithStored ? "1" : "0");
    }

    return new NextResponse(prepared.stream, { status: 200, headers });
  } catch (err) {
    if (err instanceof AiExplainError) {
      return noStoreJson(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    console.error("[api/ai/explain] unexpected error:", err);
    return noStoreJson(
      { error: "Unable to generate AI explanation right now." },
      { status: 500 }
    );
  }
}
