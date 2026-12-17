import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildGoogleAuthorizationUrl,
  createPkcePair,
  sanitizeNextPath,
  statesMatch,
} from "../src/lib/google-oauth";
import {
  createUserAccount,
  findOrCreateGoogleUser,
  updateUserAccountStatus,
} from "../src/lib/user-store";

describe("Continue with Google OAuth 2.0 + PKCE", () => {
  let tempDir = "";
  const prevStore = process.env.SCRIMM_DEV_STORE_FILE;
  const prevMongo = process.env.MONGODB_URI;
  const prevClientId = process.env.GOOGLE_CLIENT_ID;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "scrimm-google-oauth-"));
    process.env.SCRIMM_DEV_STORE_FILE = path.join(tempDir, "users.json");
    delete process.env.MONGODB_URI;
    process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
  });

  afterEach(() => {
    if (prevStore === undefined) delete process.env.SCRIMM_DEV_STORE_FILE;
    else process.env.SCRIMM_DEV_STORE_FILE = prevStore;
    if (prevMongo === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prevMongo;
    if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = prevClientId;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("generates S256 PKCE pairs, validates state safely, and builds Google OAuth URLs", () => {
    const { codeVerifier, codeChallenge } = createPkcePair();
    expect(codeVerifier.length).toBeGreaterThanOrEqual(40);
    expect(codeChallenge).not.toBe(codeVerifier);

    const url = new URL(
      buildGoogleAuthorizationUrl({
        redirectUri: "https://scrimmedu.com/api/auth/google/callback",
        state: "state-token-123",
        codeChallenge,
      })
    );
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("client_id")).toBe(
      "test-google-client-id.apps.googleusercontent.com"
    );
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe(codeChallenge);
    expect(url.searchParams.get("scope")).toBe("openid email profile");

    expect(statesMatch("abc123", "abc123")).toBe(true);
    expect(statesMatch("abc123", "abc124")).toBe(false);
    expect(sanitizeNextPath("/leaderboard")).toBe("/leaderboard");
    expect(sanitizeNextPath("https://evil.com")).toBe("/");
    expect(sanitizeNextPath("//evil.com")).toBe("/");
  });

  it("creates verified candidates, sanitizes reserved Google names, links existing accounts, and blocks suspended users", async () => {
    // 1. New user with reserved Google name gets safe candidate fallback
    const reservedRes = await findOrCreateGoogleUser({
      googleId: "google-sub-1",
      email: "admin@gmail.com",
      fullName: "Super Admin",
    });
    expect(reservedRes.status).toBe("ok");
    if (reservedRes.status === "ok") {
      expect(reservedRes.isNewUser).toBe(true);
      expect(reservedRes.user.role).toBe("candidate");
      expect(reservedRes.user.displayName.toLowerCase()).not.toContain("admin");
    }

    // 2. Existing email/password user links seamlessly with Google sign-in
    const existing = await createUserAccount({
      fullName: "Chidinma Okafor",
      email: "chidinma.okafor@gmail.com",
      password: "Password123!",
      displayName: "Chidinma O.",
    });

    const linked = await findOrCreateGoogleUser({
      googleId: "google-sub-2",
      email: "chidinma.okafor@gmail.com",
      fullName: "Chidinma Okafor",
    });
    expect(linked.status).toBe("ok");
    if (linked.status === "ok") {
      expect(linked.isNewUser).toBe(false);
      expect(linked.user.id).toBe(existing.id);
      expect(linked.user.displayName).toBe("Chidinma O.");
    }

    // 3. Suspended user is blocked from Google sign-in
    await updateUserAccountStatus({
      userId: existing.id,
      accountStatus: "suspended",
      reason: "Exam violation",
    });
    const blocked = await findOrCreateGoogleUser({
      googleId: "google-sub-2",
      email: "chidinma.okafor@gmail.com",
      fullName: "Chidinma Okafor",
    });
    expect(blocked.status).toBe("suspended");
  });
});
