import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  signSessionToken,
  validatePasswordStrength,
  verifySessionToken,
} from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  resetMemoryRateLimits,
} from "@/lib/rate-limit";
import { assertSameOrigin } from "@/lib/security";
import {
  authenticateUserWithLockout,
  createPasswordResetRequest,
  createUserAccount,
  findUserWithTokenVersion,
  MAX_FAILED_LOGIN_ATTEMPTS,
  resetPasswordWithToken,
} from "@/lib/user-store";

describe("Auth Guardrails: Rate Limiting, Brute-Force Lockout, CSRF & Session Revocation", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "scrimm-auth-sec-"));
  const prevStoreFile = process.env.SCRIMM_DEV_STORE_FILE;

  beforeAll(() => {
    process.env.SCRIMM_DEV_STORE_FILE = path.join(tmpDir, "users.json");
  });

  beforeEach(() => {
    resetMemoryRateLimits();
  });

  afterAll(() => {
    if (prevStoreFile === undefined) {
      delete process.env.SCRIMM_DEV_STORE_FILE;
    } else {
      process.env.SCRIMM_DEV_STORE_FILE = prevStoreFile;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("enforces sliding/fixed-window rate limits and extracts client IP safely", async () => {
    const req = new Request("https://scrimm.edu/api/auth/login", {
      headers: { "x-forwarded-for": "198.51.100.7, 10.0.0.1" },
    });
    expect(getClientIp(req)).toBe("198.51.100.7");

    const cfg = { limit: 3, windowMs: 60_000 };
    expect((await checkRateLimit("test:ip:1", cfg)).allowed).toBe(true);
    expect((await checkRateLimit("test:ip:1", cfg)).allowed).toBe(true);
    expect((await checkRateLimit("test:ip:1", cfg)).allowed).toBe(true);

    const blocked = await checkRateLimit("test:ip:1", cfg);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("blocks cross-origin mutating requests and allows same-origin requests", () => {
    const crossOriginReq = new Request("https://scrimm.edu/api/auth/login", {
      method: "POST",
      headers: {
        host: "scrimm.edu",
        origin: "https://evil.example",
      },
    });
    const blocked = assertSameOrigin(crossOriginReq);
    expect(blocked?.status).toBe(403);

    const sameOriginReq = new Request("https://scrimm.edu/api/auth/login", {
      method: "POST",
      headers: {
        host: "scrimm.edu",
        origin: "https://scrimm.edu",
      },
    });
    expect(assertSameOrigin(sameOriginReq)).toBeNull();
  });

  it("caps password max length to prevent hashing DoS", () => {
    expect(validatePasswordStrength("a".repeat(129))).toBeTruthy();
    expect(validatePasswordStrength("a".repeat(128))).toBeNull();
  });

  it("locks account after 5 consecutive failed logins and revokes old sessions on password reset", async () => {
    const email = `lockout.${Date.now()}@example.com`;
    const created = await createUserAccount({
      fullName: "Lockout Test",
      email,
      password: "Password123",
      displayName: "Lockout",
    });

    const oldToken = signSessionToken({
      userId: created.id,
      email,
      role: "candidate",
      tv: 0,
    });
    expect(verifySessionToken(oldToken)?.tv).toBe(0);

    // 4 wrong attempts -> invalid
    for (let i = 0; i < MAX_FAILED_LOGIN_ATTEMPTS - 1; i++) {
      const attempt = await authenticateUserWithLockout(email, "WrongPass999");
      expect(attempt.status).toBe("invalid");
    }

    // 5th wrong attempt triggers lockout
    const locked = await authenticateUserWithLockout(email, "WrongPass999");
    expect(locked.status).toBe("locked");
    if (locked.status === "locked") {
      expect(locked.retryAfterSeconds).toBeGreaterThan(0);
    }

    // Even the correct password is rejected while locked
    const whileLocked = await authenticateUserWithLockout(email, "Password123");
    expect(whileLocked.status).toBe("locked");

    // Password reset clears lockout AND increments tokenVersion (revoking oldToken)
    const resetReq = await createPasswordResetRequest(email);
    expect(resetReq?.token).toBeTruthy();
    const okReset = await resetPasswordWithToken(
      resetReq!.token,
      "FreshPass456"
    );
    expect(okReset).toBe(true);

    const afterResetRecord = await findUserWithTokenVersion(created.id);
    expect(afterResetRecord?.tokenVersion).toBe(1);

    const loginAfterReset = await authenticateUserWithLockout(
      email,
      "FreshPass456"
    );
    expect(loginAfterReset.status).toBe("ok");
  });
});
