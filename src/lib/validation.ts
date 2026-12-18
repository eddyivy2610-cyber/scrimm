import { resolve4, resolve6, resolveMx } from "node:dns/promises";

/**
 * Known disposable / temporary / non-verifiable email domains blocked at signup.
 */
export const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "guerrillamail.org",
  "sharklasers.com",
  "grr.la",
  "10minutemail.com",
  "10minutemail.net",
  "tempmail.com",
  "temp-mail.org",
  "temp-mail.io",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
  "trashmail.com",
  "trashmail.net",
  "getnada.com",
  "nada.email",
  "dispostable.com",
  "fakeinbox.com",
  "maildrop.cc",
  "throwawaymail.com",
  "mohmal.com",
  "mailnesia.com",
  "mintemail.com",
  "mytemp.email",
  "getairmail.com",
  "burnermail.io",
  "inboxbear.com",
  "spamgourmet.com",
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "invalid",
  "localhost",
]);

/**
 * Reserved / protected names that cannot be used as Full Name or Display Name
 * to prevent staff impersonation, leaderboard spoofing, or route collisions.
 */
export const RESERVED_NAMES = new Set([
  "admin",
  "administrator",
  "superadmin",
  "sysadmin",
  "moderator",
  "devmod",
  "mod",
  "staff",
  "support",
  "helpdesk",
  "help",
  "system",
  "root",
  "owner",
  "founder",
  "ceo",
  "official",
  "verified",
  "security",
  "scrimm",
  "scrimmedu",
  "scrimmadmin",
  "jamb",
  "utme",
  "proctor",
  "examiner",
  "invigilator",
  "bot",
  "ai",
  "assistant",
  "api",
  "auth",
  "login",
  "signup",
  "logout",
  "settings",
  "profile",
  "leaderboard",
  "guest",
  "anonymous",
  "null",
  "undefined",
  "unknown",
  "deleted",
]);

/**
 * Normalizes a name for reserved-word checking (strips separators & maps common leetspeak).
 */
function normalizeForReservedCheck(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[0@]/g, "o")
    .replace(/[1!|]/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5|\$/g, "s")
    .replace(/7/g, "t")
    .replace(/[^a-z]/g, "");
}

function containsReservedWord(raw: string): boolean {
  const collapsed = normalizeForReservedCheck(raw);
  if (!collapsed) return false;
  if (RESERVED_NAMES.has(collapsed)) return true;

  // Check individual whitespace/punctuation-delimited words too
  const words = raw
    .toLowerCase()
    .split(/[\s._-]+/)
    .map(normalizeForReservedCheck)
    .filter(Boolean);

  for (const w of words) {
    if (RESERVED_NAMES.has(w)) return true;
  }

  // Block obvious staff-impersonation prefixes/substrings
  for (const protectedRoot of [
    "scrimm",
    "superadmin",
    "administrator",
    "moderator",
    "official",
  ]) {
    if (collapsed.includes(protectedRoot)) return true;
  }

  return false;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates a student's Full Name:
 * - 2–80 characters
 * - Only letters, spaces, hyphens (-), apostrophes ('), and periods (.)
 * - Rejects reserved / impersonation names and control/invisible characters
 */
export function validateFullName(raw: string): ValidationResult {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) {
    return {
      valid: false,
      error: "Full name must be between 2 and 80 characters.",
    };
  }
  // Allow Unicode letters, spaces, hyphen, apostrophe, and period
  if (!/^[\p{L}][\p{L}\s'.-]*[\p{L}.]$/u.test(name)) {
    return {
      valid: false,
      error:
        "Full name may only contain letters, spaces, hyphens (-), apostrophes ('), and periods (.).",
    };
  }
  if (/[\s'.-]{3,}/.test(name)) {
    return {
      valid: false,
      error: "Full name cannot contain repeated punctuation or spacing.",
    };
  }
  if (containsReservedWord(name)) {
    return {
      valid: false,
      error: "That full name contains a reserved word and cannot be used.",
    };
  }
  return { valid: true };
}

/**
 * Validates a public Leaderboard Display Name:
 * - 2–30 characters
 * - Only letters (A-Z, a-z), digits (0-9), spaces, underscores (_), hyphens (-), and periods (.)
 * - Must start with a letter or digit
 * - Rejects reserved / impersonation names
 */
export function validateDisplayName(raw: string): ValidationResult {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 30) {
    return {
      valid: false,
      error: "Display name must be between 2 and 30 characters.",
    };
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]*[A-Za-z0-9.]$/.test(name)) {
    return {
      valid: false,
      error:
        "Display name may only contain letters, numbers, spaces, periods (.), hyphens (-), and underscores (_), and must start with a letter or number.",
    };
  }
  if (/[._-]{2,}/.test(name)) {
    return {
      valid: false,
      error: "Display name cannot contain consecutive punctuation characters.",
    };
  }
  if (containsReservedWord(name)) {
    return {
      valid: false,
      error:
        "That display name is reserved. Please choose a different leaderboard name.",
    };
  }
  return { valid: true };
}

const STRICT_EMAIL_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("DNS_TIMEOUT")), ms);
    promise
      .then((v) => {
        clearTimeout(timer);
        resolve(v);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * Checks whether an email domain has valid MX (or fallback A/AAAA) records so
 * only verifiable, mail-capable email addresses can register.
 */
export async function verifyEmailDomainDeliverable(
  domain: string
): Promise<boolean> {
  try {
    const mx = await withTimeout(resolveMx(domain), 3000);
    if (Array.isArray(mx) && mx.length > 0 && mx.some((r) => r.exchange)) {
      return true;
    }
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "ENOTFOUND" || code === "NXDOMAIN") {
      return false;
    }
    // Fallback to A / AAAA per RFC 5321 when MX is absent (ENODATA)
    if (code === "ENODATA") {
      try {
        const a = await withTimeout(resolve4(domain), 2000);
        if (a.length > 0) return true;
      } catch {
        // try IPv6
      }
      try {
        const aaaa = await withTimeout(resolve6(domain), 2000);
        if (aaaa.length > 0) return true;
      } catch {
        return false;
      }
    }
    // On transient network timeout, do not false-reject legitimate users in offline dev
    if ((err as Error)?.message === "DNS_TIMEOUT") {
      return process.env.NODE_ENV !== "production";
    }
    return false;
  }
  return false;
}

/**
 * Validates that an email address is well-formed, non-disposable, and has a
 * verifiable mail-receiving domain (MX DNS check).
 */
export async function validateVerifiableEmail(
  rawEmail: string,
  options?: { skipDnsCheck?: boolean }
): Promise<ValidationResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!email || email.length > 254 || !STRICT_EMAIL_REGEX.test(email)) {
    return {
      valid: false,
      error: "Please enter a valid email address.",
    };
  }

  const [localPart, domain] = email.split("@");
  if (
    !localPart ||
    !domain ||
    localPart.startsWith(".") ||
    localPart.endsWith(".") ||
    localPart.includes("..")
  ) {
    return {
      valid: false,
      error: "Please enter a valid email address.",
    };
  }

  const tld = domain.split(".").pop() ?? "";
  if (tld.length < 2 || !/^[a-z]+$/.test(tld)) {
    return {
      valid: false,
      error: "Please use an email address with a valid domain.",
    };
  }

  // Block exact or subdomain match on disposable email providers
  for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain === blocked || domain.endsWith(`.${blocked}`)) {
      return {
        valid: false,
        error:
          "Disposable or temporary email addresses are not allowed. Please use a real, verifiable email.",
      };
    }
  }

  const shouldSkipDns =
    options?.skipDnsCheck ?? Boolean(process.env.VITEST);

  if (!shouldSkipDns) {
    const deliverable = await verifyEmailDomainDeliverable(domain);
    if (!deliverable) {
      return {
        valid: false,
        error:
          "We could not verify that this email domain can receive mail. Please check for typos or use another email.",
      };
    }
  }

  return { valid: true };
}
