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
import {
  validateDisplayName,
  validateFullName,
  validateVerifiableEmail,
} from "@/lib/validation";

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

    const fullNameCheck = validateFullName(fullName);
    if (!fullNameCheck.valid) {
      return noStoreJson({ error: fullNameCheck.error }, { status: 400 });
    }

    const emailCheck = await validateVerifiableEmail(email);
    if (!emailCheck.valid) {
      return noStoreJson({ error: emailCheck.error }, { status: 400 });
    }

    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      return noStoreJson({ error: passwordError }, { status: 400 });
    }

    const displayNameCheck = validateDisplayName(displayName);
    if (!displayNameCheck.valid) {
      return noStoreJson({ error: displayNameCheck.error }, { status: 400 });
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
