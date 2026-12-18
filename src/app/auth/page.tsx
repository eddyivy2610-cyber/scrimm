import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthView } from "@/components/AuthView";
import { getAuthenticatedUser } from "@/lib/auth-guard";
import { getPracticeQuestions } from "@/lib/question-bank";

async function AuthPageLoader() {
  await connection();
  const user = await getAuthenticatedUser();
  if (user) {
    redirect("/");
  }
  const { subjects } = await getPracticeQuestions();
  return <AuthView availableSubjects={subjects} />;
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f6f8] flex items-center justify-center text-sm text-gray-600">
          Loading authentication...
        </div>
      }
    >
      <AuthPageLoader />
    </Suspense>
  );
}
