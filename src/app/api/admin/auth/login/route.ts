import { setAdminSessionCookie } from "@/lib/admin-auth";
import { authenticateAdminWithLockout } from "@/lib/admin-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { assertSameOrigin, noStoreJson } from "@/lib/security";

export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request);
  const ipLimit = await checkRateLimit(`admin:login:ip:${ip}`, {
    limit: 20,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipLimit.allowed) {
    const res = noStoreJson(
      {
        error: `Too many login attempts. Please wait ${ipLimit.retryAfterSeconds}s.`,
      },
      { status: 429 }
    );
    res.headers.set("Retry-After", String(ipLimit.retryAfterSeconds));
    return res;
  }

  let body: { email?: unknown; password?: unknown };
  try {
    body = (await request.json()) as { email?: unknown; password?: unknown };
  } catch {
    return noStoreJson({ error: "Invalid request payload." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    return noStoreJson(
      { error: "Admin email and password are required." },
      { status: 400 }
    );
  }

  const result = await authenticateAdminWithLockout(email, password);
  if (result.status === "locked") {
    const res = noStoreJson(
      {
        error: `Admin account temporarily locked after repeated failed attempts. Try again in ${Math.ceil(result.retryAfterSeconds / 60)} min.`,
      },
      { status: 423 }
    );
    res.headers.set("Retry-After", String(result.retryAfterSeconds));
    return res;
  }

  if (result.status === "suspended") {
    return noStoreJson(
      { error: "This administrator account has been suspended." },
      { status: 403 }
    );
  }

  if (result.status !== "ok") {
    return noStoreJson(
      { error: "Invalid admin email or password." },
      { status: 401 }
    );
  }

  await setAdminSessionCookie({
    adminId: result.admin.id,
    email: result.admin.email,
    adminRole: result.admin.adminRole,
    tv: result.tokenVersion,
  });

  return noStoreJson({ admin: result.admin });
}
