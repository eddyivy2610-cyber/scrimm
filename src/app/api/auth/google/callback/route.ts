import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie, signSessionToken } from "@/lib/auth";
import {
  consumeGoogleOAuthCookie,
  exchangeGoogleCodeForProfile,
  getGoogleRedirectUri,
  isGoogleOAuthConfigured,
  statesMatch,
} from "@/lib/google-oauth";
import { findOrCreateGoogleUser } from "@/lib/user-store";
import { validateVerifiableEmail } from "@/lib/validation";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(
      new URL("/auth?error=google_not_configured", origin)
    );
  }

  const errorParam = req.nextUrl.searchParams.get("error");
  if (errorParam) {
    await consumeGoogleOAuthCookie();
    return NextResponse.redirect(
      new URL("/auth?error=google_cancelled", origin)
    );
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const stored = await consumeGoogleOAuthCookie();

  if (!code || !state || !stored || !statesMatch(stored.state, state)) {
    return NextResponse.redirect(new URL("/auth?error=google_state", origin));
  }

  try {
    const redirectUri = getGoogleRedirectUri(origin);
    const profile = await exchangeGoogleCodeForProfile({
      code,
      codeVerifier: stored.codeVerifier,
      redirectUri,
    });

    if (!profile.emailVerified) {
      return NextResponse.redirect(
        new URL("/auth?error=google_unverified_email", origin)
      );
    }

    const emailCheck = await validateVerifiableEmail(profile.email);
    if (!emailCheck.valid) {
      return NextResponse.redirect(
        new URL("/auth?error=google_invalid_email", origin)
      );
    }

    const result = await findOrCreateGoogleUser({
      googleId: profile.sub,
      email: profile.email.trim().toLowerCase(),
      fullName: profile.name,
    });

    if (result.status === "suspended") {
      return NextResponse.redirect(
        new URL("/auth?error=account_suspended", origin)
      );
    }

    const token = signSessionToken({
      userId: result.user.id,
      email: result.user.email,
      role: result.user.role,
      tv: result.tokenVersion,
    });
    await setSessionCookie(token);

    const destination =
      stored.next && stored.next !== "/"
        ? stored.next
        : result.user.role === "admin"
          ? "/devmod"
          : "/";

    return NextResponse.redirect(new URL(destination, origin));
  } catch {
    return NextResponse.redirect(new URL("/auth?error=google_failed", origin));
  }
}
