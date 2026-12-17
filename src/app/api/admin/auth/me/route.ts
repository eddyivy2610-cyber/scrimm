import { connection } from "next/server";
import { getAuthenticatedAdmin } from "@/lib/auth-guard";
import { noStoreJson } from "@/lib/security";

export async function GET() {
  await connection();
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return noStoreJson({ admin: null }, { status: 401 });
  }
  return noStoreJson({ admin });
}
