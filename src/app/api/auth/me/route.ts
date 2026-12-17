import { NextResponse } from "next/server";
import { getSessionPayload } from "@/lib/auth";
import { findUserById } from "@/lib/user-store";

export async function GET() {
  const session = await getSessionPayload();
  if (!session) {
    return NextResponse.json({ user: null });
  }

  const user = await findUserById(session.userId);
  return NextResponse.json({ user });
}
