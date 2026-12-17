import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  hashPassword,
  signSessionToken,
  validatePasswordStrength,
  verifyPassword,
  verifySessionToken,
} from "@/lib/auth";
import { checkPracticeAnswer, getPracticeQuestions } from "@/lib/question-bank";
import {
  authenticateUser,
  createPasswordResetRequest,
  createUserAccount,
  findUserById,
  resetPasswordWithToken,
  toggleUserBookmark,
  updateUserProfile,
} from "@/lib/user-store";

describe("Phase 2: Auth, Profile & Practice Mode", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "scrimm-auth-p2-"));
  const prevStoreFile = process.env.SCRIMM_DEV_STORE_FILE;

  beforeAll(() => {
    process.env.SCRIMM_DEV_STORE_FILE = path.join(tmpDir, "users.json");
  });

  afterAll(() => {
    if (prevStoreFile === undefined) {
      delete process.env.SCRIMM_DEV_STORE_FILE;
    } else {
      process.env.SCRIMM_DEV_STORE_FILE = prevStoreFile;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("enforces password length >= 8, hashes with scrypt, and signs/verifies session tokens", () => {
    expect(validatePasswordStrength("short7")).toBeTruthy();
    expect(validatePasswordStrength("longpass8")).toBeNull();

    const hash = hashPassword("Secret123!");
    expect(verifyPassword("Secret123!", hash)).toBe(true);
    expect(verifyPassword("WrongPass!", hash)).toBe(false);

    const token = signSessionToken({
      userId: "u-1",
      email: "ada@example.com",
      role: "candidate",
    });
    const verified = verifySessionToken(token);
    expect(verified?.userId).toBe("u-1");
    expect(verified?.role).toBe("candidate");

    // Tampered token must fail verification
    expect(verifySessionToken(`${token}tampered`)).toBeNull();
  });

  it("creates candidate account, authenticates, updates optional profile & bookmarks, and resets password", async () => {
    const uniqueEmail = `ada.${Date.now()}@example.com`;

    const created = await createUserAccount({
      fullName: "Adaeze Nwosu",
      email: uniqueEmail,
      password: "Password123",
      displayName: "Ada N.",
    });

    expect(created.email).toBe(uniqueEmail);
    expect(created.role).toBe("candidate");
    expect(created.displayName).toBe("Ada N.");

    await expect(
      createUserAccount({
        fullName: "Adaeze Nwosu",
        email: uniqueEmail,
        password: "Password123",
        displayName: "Ada2",
      })
    ).rejects.toThrow("EMAIL_TAKEN");

    const authed = await authenticateUser(uniqueEmail, "Password123");
    expect(authed?.id).toBe(created.id);
    expect(await authenticateUser(uniqueEmail, "WrongPass123")).toBeNull();

    const updated = await updateUserProfile(created.id, {
      phone: "08031234567",
      field: "science",
      subjectCombination: ["English", "Mathematics", "Physics", "Chemistry"],
      targetScore: 340,
      leaderboardOptOut: true,
    });
    expect(updated?.phone).toBe("08031234567");
    expect(updated?.subjectCombination).toEqual([
      "English",
      "Mathematics",
      "Physics",
      "Chemistry",
    ]);
    expect(updated?.targetScore).toBe(340);
    expect(updated?.leaderboardOptOut).toBe(true);

    const bm1 = await toggleUserBookmark(created.id, "hash-1");
    expect(bm1).toEqual(["hash-1"]);
    const bm2 = await toggleUserBookmark(created.id, "hash-1");
    expect(bm2).toEqual([]);

    const resetReq = await createPasswordResetRequest(uniqueEmail);
    expect(resetReq?.token).toBeTruthy();

    const resetOk = await resetPasswordWithToken(
      resetReq!.token,
      "NewPassword456"
    );
    expect(resetOk).toBe(true);
    expect(await authenticateUser(uniqueEmail, "Password123")).toBeNull();
    expect(
      (await authenticateUser(uniqueEmail, "NewPassword456"))?.id
    ).toBe(created.id);

    const fetched = await findUserById(created.id);
    expect(fetched?.displayName).toBe("Ada N.");
  });

  it("filters practice questions by subject and year without leaking correctOption, and checks answers on server", async () => {
    const math2023 = await getPracticeQuestions({
      subject: "Mathematics",
      year: 2023,
    });
    expect(math2023.questions.length).toBe(15);
    expect(math2023.years).toContain(2023);
    expect(
      "correctOption" in (math2023.questions[0] as unknown as Record<string, unknown>)
    ).toBe(false);

    const firstHash = math2023.questions[0].sourceHash;
    const check = await checkPracticeAnswer(firstHash, "C");
    expect(check).toBeTruthy();
    expect(["A", "B", "C", "D"]).toContain(check?.correctOption);
  });
});
