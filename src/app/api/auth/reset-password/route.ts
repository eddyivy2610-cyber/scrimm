import { clearSessionCookie, validatePasswordStrength } from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { resetPasswordWithToken } from "@/lib/user-store";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export async function POST(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  try {
    const ip = getClientIp(request);
    const ipLimit = await checkRateLimit(`auth:reset:ip:${ip}`, {
      limit: 10,
      windowMs: FIFTEEN_MINUTES_MS,
    });
    if (!ipLimit.allowed) {
      return rateLimitResponse(
        ipLimit.retryAfterSeconds,
        "Too many password reset attempts. Please try again later."
      );
    }

    const body = (await request.json()) as {
      token?: string;
      password?: string;
    };

    const token = typeof body.token === "string" ? body.token.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!token) {
      return noStoreJson(
        { error: "Reset token is required." },
        { status: 400 }
      );
    }

    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      return noStoreJson({ error: passwordError }, { status: 400 });
    }

    const updated = await resetPasswordWithToken(token, password);
    if (!updated) {
      return noStoreJson(
        { error: "Reset token is invalid or expired." },
        { status: 400 }
      );
    }

    await clearSessionCookie();
    return noStoreJson({ ok: true });
  } catch {
    return noStoreJson(
      { error: "Unable to reset password." },
      { status: 500 }
    );
  }
}
