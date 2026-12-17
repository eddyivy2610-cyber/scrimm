import {
  setSessionCookie,
  signSessionToken,
  validatePasswordStrength,
} from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { createUserAccount } from "@/lib/user-store";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export async function POST(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  try {
    const ip = getClientIp(request);
    const ipLimit = await checkRateLimit(`auth:signup:ip:${ip}`, {
      limit: 10,
      windowMs: FIFTEEN_MINUTES_MS,
    });
    if (!ipLimit.allowed) {
      return rateLimitResponse(
        ipLimit.retryAfterSeconds,
        "Too many signup attempts. Please try again later."
      );
    }

    const body = (await request.json()) as {
      fullName?: string;
      email?: string;
      password?: string;
      displayName?: string;
      consent?: boolean;
    };

    const fullName =
      typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const displayName =
      typeof body.displayName === "string" ? body.displayName.trim() : "";
    const consent = body.consent === true;

    if (!fullName || fullName.length > 100) {
      return noStoreJson(
        { error: "Full name is required (max 100 characters)." },
        { status: 400 }
      );
    }

    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return noStoreJson(
        { error: "A valid email address is required." },
        { status: 400 }
      );
    }

    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      return noStoreJson({ error: passwordError }, { status: 400 });
    }

    if (!displayName || displayName.length > 40) {
      return noStoreJson(
        { error: "Display name for the leaderboard is required (max 40 characters)." },
        { status: 400 }
      );
    }

    if (!consent) {
      return noStoreJson(
        { error: "You must accept the terms and privacy policy." },
        { status: 400 }
      );
    }

    const user = await createUserAccount({
      fullName,
      email,
      password,
      displayName,
    });

    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      tv: 0,
    });
    await setSessionCookie(token);

    return noStoreJson({ user }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "EMAIL_TAKEN") {
      return noStoreJson(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }
    return noStoreJson(
      { error: "Unable to create account right now." },
      { status: 500 }
    );
  }
}
