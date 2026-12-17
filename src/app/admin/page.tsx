import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminDashboard } from "@/components/AdminDashboard";
import { getAuthenticatedAdmin } from "@/lib/auth-guard";

async function AdminGate() {
  await connection();
  const admin = await getAuthenticatedAdmin();

  if (!admin) {
    redirect("/admin/login");
  }

  return <AdminDashboard admin={admin} />;
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#fafafa] flex items-center justify-center text-xs text-neutral-500">
          Loading Scrimm Admin...
        </div>
      }
    >
      <AdminGate />
    </Suspense>
  );
}
