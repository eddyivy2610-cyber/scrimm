import { setSessionCookie, signSessionToken } from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { authenticateUserWithLockout } from "@/lib/user-store";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export async function POST(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  try {
    const ip = getClientIp(request);
    const ipLimit = await checkRateLimit(`auth:login:ip:${ip}`, {
      limit: 20,
      windowMs: FIFTEEN_MINUTES_MS,
    });
    if (!ipLimit.allowed) {
      return rateLimitResponse(
        ipLimit.retryAfterSeconds,
        "Too many login attempts from this network. Please try again later."
      );
    }

    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password || password.length > 128) {
      return noStoreJson(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const emailLimit = await checkRateLimit(`auth:login:email:${email}`, {
      limit: 10,
      windowMs: FIFTEEN_MINUTES_MS,
    });
    if (!emailLimit.allowed) {
      return rateLimitResponse(
        emailLimit.retryAfterSeconds,
        "Too many login attempts for this account. Please try again later."
      );
    }

    const attempt = await authenticateUserWithLockout(email, password);
    if (attempt.status === "locked") {
      const mins = Math.max(1, Math.ceil(attempt.retryAfterSeconds / 60));
      return rateLimitResponse(
        attempt.retryAfterSeconds,
        `Account temporarily locked due to failed logins. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`
      );
    }

    if (attempt.status !== "ok") {
      return noStoreJson(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const token = signSessionToken({
      userId: attempt.user.id,
      email: attempt.user.email,
      role: attempt.user.role,
      tv: attempt.tokenVersion,
    });
    await setSessionCookie(token);

    return noStoreJson({ user: attempt.user });
  } catch {
    return noStoreJson(
      { error: "Unable to sign in right now." },
      { status: 500 }
    );
  }
}
