import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminDashboard } from "@/components/AdminDashboard";
import { getAuthenticatedUser } from "@/lib/auth-guard";

async function AdminGate() {
  await connection();
  const user = await getAuthenticatedUser();

  if (!user) {
    redirect("/auth?next=/admin");
  }

  if (user.role !== "admin") {
    return (
      <main className="min-h-dvh bg-[#f7f8fa] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-gray-200 rounded-2xl p-6 text-center space-y-4 shadow-xs">
          <div className="w-12 h-12 mx-auto rounded-full bg-red-50 text-red-600 flex items-center justify-center font-extrabold text-lg">
            403
          </div>
          <h1 className="text-lg font-extrabold text-gray-900">
            Administrator Access Required
          </h1>
          <p className="text-xs sm:text-sm text-gray-600">
            Your account ({user.email}) does not have administrator permissions
            for Scrimm Admin.
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <Link
              href="/"
              className="px-5 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return <AdminDashboard admin={user} />;
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#f7f8fa] flex items-center justify-center text-sm text-gray-500">
          Loading Scrimm Admin...
        </div>
      }
    >
      <AdminGate />
    </Suspense>
  );
}
