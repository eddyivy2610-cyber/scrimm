import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminAuthView } from "@/components/AdminAuthView";
import { getAuthenticatedAdmin } from "@/lib/auth-guard";

async function AdminLoginGate() {
  await connection();
  const admin = await getAuthenticatedAdmin();
  if (admin) {
    redirect("/admin");
  }
  return <AdminAuthView />;
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#fafafa] flex items-center justify-center text-xs text-neutral-500">
          Loading Scrimm Admin...
        </div>
      }
    >
      <AdminLoginGate />
    </Suspense>
  );
}
