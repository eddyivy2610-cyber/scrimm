import crypto from "node:crypto";
import { cookies } from "next/headers";

export const GOOGLE_OAUTH_COOKIE_NAME = "scrimm_google_oauth";
const GOOGLE_OAUTH_TTL_SECONDS = 60 * 10; // 10 minutes

export interface GoogleOAuthStateCookie {
  state: string;
  codeVerifier: string;
  next: string;
}

export interface GoogleUserProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  givenName?: string;
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function getGoogleRedirectUri(requestOrigin: string): string {
  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const base = (configuredOrigin || requestOrigin).replace(/\/+$/, "");
  return `${base}/api/auth/google/callback`;
}

export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed === "/admin" ||
    trimmed.startsWith("/admin/")
  ) {
    return "/";
  }
  return trimmed;
}

export function createPkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function buildGoogleAuthorizationUrl(params: {
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("GOOGLE_CLIENT_ID is not configured.");
  }

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function setGoogleOAuthCookie(
  payload: GoogleOAuthStateCookie
): Promise<void> {
  const jar = await cookies();
  jar.set(
    GOOGLE_OAUTH_COOKIE_NAME,
    Buffer.from(JSON.stringify(payload), "utf8").toString("base64url"),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: GOOGLE_OAUTH_TTL_SECONDS,
    }
  );
}

export async function consumeGoogleOAuthCookie(): Promise<GoogleOAuthStateCookie | null> {
  const jar = await cookies();
  const raw = jar.get(GOOGLE_OAUTH_COOKIE_NAME)?.value;
  jar.set(GOOGLE_OAUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  if (!raw) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8")
    ) as Partial<GoogleOAuthStateCookie>;
    if (
      typeof parsed.state !== "string" ||
      typeof parsed.codeVerifier !== "string"
    ) {
      return null;
    }
    return {
      state: parsed.state,
      codeVerifier: parsed.codeVerifier,
      next: sanitizeNextPath(parsed.next),
    };
  } catch {
    return null;
  }
}

export function statesMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function exchangeGoogleCodeForProfile(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<GoogleUserProfile> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth credentials are not configured.");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: "authorization_code",
      code_verifier: params.codeVerifier,
    }),
    cache: "no-store",
  });

  if (!tokenRes.ok) {
    throw new Error("Failed to exchange Google authorization code.");
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error("Missing Google access token.");
  }

  const profileRes = await fetch(
    "https://openidconnect.googleapis.com/v1/userinfo",
    {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: "no-store",
    }
  );

  if (!profileRes.ok) {
    throw new Error("Failed to fetch Google user profile.");
  }

  const profile = (await profileRes.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    given_name?: string;
  };

  if (!profile.sub || !profile.email) {
    throw new Error("Google profile did not include an email address.");
  }

  return {
    sub: profile.sub,
    email: profile.email.trim().toLowerCase(),
    emailVerified: Boolean(profile.email_verified),
    name: (profile.name || profile.given_name || "Scrimm Student").trim(),
    givenName: profile.given_name?.trim(),
  };
}
