import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminAuthView } from "@/components/AdminAuthView";
import { getAuthenticatedAdmin } from "@/lib/auth-guard";

async function AdminLoginGate() {
  await connection();
  const admin = await getAuthenticatedAdmin();
  if (admin) {
    redirect("/devmod");
  }
  return <AdminAuthView />;
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#0b0f19] flex items-center justify-center text-xs text-slate-400">
          Loading Scrimm Admin...
        </div>
      }
    >
      <AdminLoginGate />
    </Suspense>
  );
}
