import { clearAdminSessionCookie } from "@/lib/admin-auth";
import { assertSameOrigin, noStoreJson } from "@/lib/security";

export async function POST(request: Request) {
  const csrfError = assertSameOrigin(request);
  if (csrfError) return csrfError;

  await clearAdminSessionCookie();
  return noStoreJson({ ok: true });
}
