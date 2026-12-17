import { NextResponse } from "next/server";

/**
 * Verifies that mutating browser requests carrying an `Origin` header match
 * the server's `Host` / `x-forwarded-host` (CSRF defense-in-depth alongside SameSite=Lax).
 */
export function assertSameOrigin(request: Request): NextResponse | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;

  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return null;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = host.split(",")[0].trim().toLowerCase();
    if (originHost !== expectedHost) {
      return NextResponse.json(
        { error: "Cross-origin request blocked." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  return null;
}

export function noStoreJson<T>(body: T, init?: ResponseInit): NextResponse<T> {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  headers.set("Pragma", "no-cache");
  return NextResponse.json(body, { ...init, headers });
}
