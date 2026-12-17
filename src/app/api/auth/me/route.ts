import { getAuthenticatedUser } from "@/lib/auth-guard";
import { noStoreJson } from "@/lib/security";

export async function GET() {
  const user = await getAuthenticatedUser();
  return noStoreJson({ user });
}
