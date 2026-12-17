import { NextResponse } from "next/server";
import { createPasswordResetRequest } from "@/lib/user-store";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string };
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const result = await createPasswordResetRequest(email);

    // Always return generic confirmation so email existence is not leaked.
    // In non-production dev without email provider, include a local preview token.
    return NextResponse.json({
      ok: true,
      message:
        "If an account exists for that email, password reset instructions have been sent.",
      ...(process.env.NODE_ENV !== "production" && result
        ? { previewResetToken: result.token }
        : {}),
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to process password reset request." },
      { status: 500 }
    );
  }
}
