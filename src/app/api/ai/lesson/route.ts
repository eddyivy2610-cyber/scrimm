import { NextResponse } from "next/server";
import { AiExplainError, prepareTopicLessonStream } from "@/lib/ai-explain";
import { requireAuth } from "@/lib/auth-guard";
import { checkRateLimit } from "@/lib/rate-limit";
import { assertSameOrigin, noStoreJson } from "@/lib/security";

const LESSON_RATE_LIMIT_MAX = 12;
const LESSON_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;

export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAuth();
  if (auth.response) return auth.response;

  const limit = await checkRateLimit(`ai:lesson:${auth.user.id}`, {
    limit: LESSON_RATE_LIMIT_MAX,
    windowMs: LESSON_RATE_LIMIT_WINDOW_SECONDS * 1000,
  });

  if (!limit.allowed) {
    const res = noStoreJson(
      {
        error: `Too many lesson requests. Please wait ${limit.retryAfterSeconds}s and try again.`,
        code: "RATE_LIMITED",
      },
      { status: 429 }
    );
    res.headers.set("Retry-After", String(limit.retryAfterSeconds));
    return res;
  }

  let body: {
    attemptId?: unknown;
    subject?: unknown;
    topic?: unknown;
  };
  try {
    body = (await request.json()) as {
      attemptId?: unknown;
      subject?: unknown;
      topic?: unknown;
    };
  } catch {
    return noStoreJson({ error: "Invalid request payload." }, { status: 400 });
  }

  const attemptId =
    typeof body.attemptId === "string" ? body.attemptId.trim() : "";
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const topic =
    typeof body.topic === "string" && body.topic.trim()
      ? body.topic.trim()
      : "General";

  if (!attemptId || !subject) {
    return noStoreJson(
      { error: "attemptId and subject are required." },
      { status: 400 }
    );
  }

  try {
    const prepared = await prepareTopicLessonStream({
      userId: auth.user.id,
      attemptId,
      subject,
      topic,
      signal: request.signal,
    });

    return new NextResponse(prepared.stream, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-AI-Model": prepared.model,
        "X-Missed-Count": String(prepared.missedCount),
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
    console.error("[api/ai/lesson] unexpected error:", err);
    return noStoreJson(
      { error: "Unable to generate topic mini-lesson right now." },
      { status: 500 }
    );
  }
}
