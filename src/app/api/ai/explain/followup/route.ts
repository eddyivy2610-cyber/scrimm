import { NextResponse } from "next/server";
import {
  AiExplainError,
  prepareFollowUpStream,
  verifyExplainAccess,
  type FollowUpMessage,
} from "@/lib/ai-explain";
import { requireAuth } from "@/lib/auth-guard";
import { getAttemptById } from "@/lib/exam-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { OPTION_KEYS, type OptionKey } from "@/models/Question";

const FOLLOWUP_RATE_LIMIT_MAX = 30;
const FOLLOWUP_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;

export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAuth();
  if (auth.response) return auth.response;

  const limit = await checkRateLimit(`ai:followup:${auth.user.id}`, {
    limit: FOLLOWUP_RATE_LIMIT_MAX,
    windowMs: FOLLOWUP_RATE_LIMIT_WINDOW_SECONDS * 1000,
  });

  if (!limit.allowed) {
    const res = noStoreJson(
      {
        error: `Too many follow-up requests. Please wait ${limit.retryAfterSeconds}s and try again.`,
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
    previousExplanation?: unknown;
    history?: unknown;
    message?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid request payload." }, { status: 400 });
  }

  const sourceHash =
    typeof body.sourceHash === "string" ? body.sourceHash.trim() : "";
  const context = body.context;
  const attemptId =
    typeof body.attemptId === "string" && body.attemptId.trim()
      ? body.attemptId.trim()
      : null;
  const message = typeof body.message === "string" ? body.message : "";
  const previousExplanation =
    typeof body.previousExplanation === "string"
      ? body.previousExplanation
      : undefined;
  const rawSelected =
    typeof body.selectedOption === "string"
      ? body.selectedOption.trim().toUpperCase()
      : "";
  let selectedOption: OptionKey | null = OPTION_KEYS.includes(
    rawSelected as OptionKey
  )
    ? (rawSelected as OptionKey)
    : null;

  const history: FollowUpMessage[] = Array.isArray(body.history)
    ? body.history
        .filter(
          (item): item is FollowUpMessage =>
            Boolean(item) &&
            typeof item === "object" &&
            ((item as { role?: unknown }).role === "user" ||
              (item as { role?: unknown }).role === "assistant") &&
            typeof (item as { content?: unknown }).content === "string"
        )
        .map((item) => ({ role: item.role, content: item.content }))
    : [];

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

    const prepared = await prepareFollowUpStream({
      question,
      selectedOption,
      previousExplanation,
      history,
      message,
      signal: request.signal,
    });

    return new NextResponse(prepared.stream, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-AI-Model": prepared.model,
        "X-RateLimit-Remaining": String(limit.remaining),
      },
    });
  } catch (err) {
    if (err instanceof AiExplainError) {
      return noStoreJson(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    console.error("[api/ai/explain/followup] unexpected error:", err);
    return noStoreJson(
      { error: "Unable to answer follow-up question right now." },
      { status: 500 }
    );
  }
}
