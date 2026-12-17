import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { createPasswordResetRequest } from "@/lib/user-store";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export async function POST(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  try {
    const ip = getClientIp(request);
    const ipLimit = await checkRateLimit(`auth:forgot:ip:${ip}`, {
      limit: 5,
      windowMs: FIFTEEN_MINUTES_MS,
    });
    if (!ipLimit.allowed) {
      return rateLimitResponse(
        ipLimit.retryAfterSeconds,
        "Too many password reset requests. Please try again later."
      );
    }

    const body = (await request.json()) as { email?: string };
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return noStoreJson(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const emailLimit = await checkRateLimit(`auth:forgot:email:${email}`, {
      limit: 3,
      windowMs: FIFTEEN_MINUTES_MS,
    });
    if (!emailLimit.allowed) {
      return rateLimitResponse(
        emailLimit.retryAfterSeconds,
        "Too many password reset requests for this email. Please wait before trying again."
      );
    }

    const result = await createPasswordResetRequest(email);

    // Always return generic confirmation so email existence is not leaked.
    return noStoreJson({
      ok: true,
      message:
        "If an account exists for that email, password reset instructions have been sent.",
      ...(process.env.NODE_ENV !== "production" && result
        ? { previewResetToken: result.token }
        : {}),
    });
  } catch {
    return noStoreJson(
      { error: "Unable to process password reset request." },
      { status: 500 }
    );
  }
}
