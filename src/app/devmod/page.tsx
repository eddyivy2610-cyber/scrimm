import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminDashboard } from "@/components/AdminDashboard";
import { getAuthenticatedAdmin } from "@/lib/auth-guard";

async function AdminGate() {
  await connection();
  const admin = await getAuthenticatedAdmin();

  if (!admin) {
    redirect("/devmod/login");
  }

  return <AdminDashboard admin={admin} />;
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#0b0f19] flex items-center justify-center text-xs text-slate-400">
          Loading Scrimm Admin...
        </div>
      }
    >
      <AdminGate />
    </Suspense>
  );
}
