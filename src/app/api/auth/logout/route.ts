import { clearSessionCookie } from "@/lib/auth";
import { assertSameOrigin, noStoreJson } from "@/lib/security";

export async function POST(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  await clearSessionCookie();
  return noStoreJson({ ok: true });
}
