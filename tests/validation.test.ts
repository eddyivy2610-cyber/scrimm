import { describe, expect, it } from "vitest";
import {
  validateDisplayName,
  validateFullName,
  validateVerifiableEmail,
} from "@/lib/validation";

describe("Verifiable Email, Reserved Names & Character Restrictions", () => {
  it("blocks disposable, fake, and malformed emails while allowing real domains", async () => {
    expect(
      (await validateVerifiableEmail("student@mailinator.com", { skipDnsCheck: true })).valid
    ).toBe(false);
    expect(
      (await validateVerifiableEmail("foo@10minutemail.com", { skipDnsCheck: true })).valid
    ).toBe(false);
    expect(
      (await validateVerifiableEmail("user@example.com", { skipDnsCheck: true })).valid
    ).toBe(false);
    expect(
      (await validateVerifiableEmail("bad..email@gmail.com", { skipDnsCheck: true })).valid
    ).toBe(false);
    expect(
      (await validateVerifiableEmail("ada.okafor@gmail.com", { skipDnsCheck: true })).valid
    ).toBe(true);
  });

  it("blocks reserved names (including leetspeak & impersonation) and invalid characters in Full Name", () => {
    expect(validateFullName("Admin User").valid).toBe(false);
    expect(validateFullName("Scrimm Official").valid).toBe(false);
    expect(validateFullName("Sup3rAdm1n").valid).toBe(false);
    expect(validateFullName("Ada123").valid).toBe(false);
    expect(validateFullName("Ada <script>").valid).toBe(false);
    expect(validateFullName("Chinedu O'Brien-Nwosu").valid).toBe(true);
    expect(validateFullName("Amina Bello").valid).toBe(true);
  });

  it("blocks reserved names and disallowed characters in Leaderboard Display Name", () => {
    expect(validateDisplayName("admin").valid).toBe(false);
    expect(validateDisplayName("4dm1n").valid).toBe(false);
    expect(validateDisplayName("Scrimm_Mod").valid).toBe(false);
    expect(validateDisplayName("JAMB_Official").valid).toBe(false);
    expect(validateDisplayName("ada@home").valid).toBe(false);
    expect(validateDisplayName("_leading").valid).toBe(false);
    expect(validateDisplayName("ada..n").valid).toBe(false);
    expect(validateDisplayName("Ada N.").valid).toBe(true);
    expect(validateDisplayName("Tunde_2026").valid).toBe(true);
  });
});
