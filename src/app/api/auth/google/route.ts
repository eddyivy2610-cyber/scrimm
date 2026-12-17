import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleAuthorizationUrl,
  createPkcePair,
  getGoogleRedirectUri,
  isGoogleOAuthConfigured,
  sanitizeNextPath,
  setGoogleOAuthCookie,
} from "@/lib/google-oauth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`auth:google:start:${ip}`, {
    limit: 20,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.redirect(
      new URL("/auth?error=google_rate_limited", req.nextUrl.origin)
    );
  }

  const nextPath = sanitizeNextPath(req.nextUrl.searchParams.get("next"));

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(
      new URL("/auth?error=google_not_configured", req.nextUrl.origin)
    );
  }

  const state = crypto.randomBytes(32).toString("base64url");
  const { codeVerifier, codeChallenge } = createPkcePair();
  const redirectUri = getGoogleRedirectUri(req.nextUrl.origin);

  await setGoogleOAuthCookie({
    state,
    codeVerifier,
    next: nextPath,
  });

  const authUrl = buildGoogleAuthorizationUrl({
    redirectUri,
    state,
    codeChallenge,
  });

  return NextResponse.redirect(authUrl);
}
