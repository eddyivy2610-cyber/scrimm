import type { Metadata } from "next";
import Link from "next/link";
import React from "react";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";

export const metadata: Metadata = {
  title: "Privacy Policy — Scrimm Educational",
  description:
    "How Scrimm Educational collects, uses, and protects student account and examination data.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#f5f6f8] text-gray-900 flex flex-col">
      <header className="bg-white border-b border-gray-200/80 px-4 sm:px-8 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <ScrimmLogoMark size="md" />
            <span className="text-xl font-extrabold tracking-tight text-gray-900 leading-none">
              scrimm
              <sub className="text-[#2563eb] text-xs font-extrabold ml-0.5">
                edu
              </sub>
            </span>
          </Link>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <Link
              href="/terms"
              className="text-gray-600 hover:text-[#2563eb] transition-colors"
            >
              Terms of Service
            </Link>
            <Link
              href="/"
              className="text-[#2563eb] hover:text-[#1d4ed8] transition-colors"
            >
              ← Back to Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-8 py-8 sm:py-12">
        <article className="bg-white border border-gray-200/80 rounded-2xl shadow-2xs p-6 sm:p-10 space-y-6 animate-fade-up">
          <div className="border-b border-gray-100 pb-5 space-y-2">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#eff6ff] text-[#1d4ed8] text-[11px] font-bold">
              Legal &amp; Privacy
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
              Privacy Policy
            </h1>
            <p className="text-xs text-gray-500">
              Effective Date: December 17, 2026 · Platform: Scrimm Educational
            </p>
          </div>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              1. Information We Collect
            </h2>
            <p>
              When you create an account or practise on{" "}
              <strong>Scrimm Educational</strong>, we collect only the information
              needed to operate your UTME CBT practice and ranked examination
              experience:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Account details:</strong> Full name, verifiable email
                address, leaderboard display name, and encrypted password hash
                (or Google account identifier if you use{" "}
                <em>Continue with Google</em>).
              </li>
              <li>
                <strong>Optional study profile:</strong> Phone number, study
                field (Science, Arts, Commercial), UTME subject combination,
                target score, and leaderboard visibility preference.
              </li>
              <li>
                <strong>Examination &amp; practice activity:</strong> Saved
                bookmarks, practice answers, timed mock and ranked examination
                attempts, scores, completion times, and session integrity logs.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              2. How We Use Your Information
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Authenticate your account securely and maintain active exam
                sessions across page refreshes or brief network drops.
              </li>
              <li>
                Score practice tests, full UTME mocks, and scheduled ranked
                examinations on our servers.
              </li>
              <li>
                Compute Official and Personal Best leaderboards while enforcing
                anti-cheating and fair-play rules.
              </li>
              <li>
                Provide cached or live AI explanations during practice and
                post-exam review modes.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              3. Public Leaderboard Privacy &amp; Opt-Out
            </h2>
            <p>
              Public leaderboards display <strong>only</strong> your chosen
              display name, initials, score, completion time, and attempt count.{" "}
              <strong>
                We never expose your email address or phone number on any public
                page or API.
              </strong>{" "}
              You may opt out of public leaderboards at any time from{" "}
              <strong>Settings</strong>; opting out hides your public entry
              while preserving your private exam history.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              4. Cookies &amp; Authentication
            </h2>
            <p>
              Scrimm Educational uses strictly necessary, signed{" "}
              <code>HttpOnly</code> cookies to keep you signed in and protect
              OAuth sign-in flows against CSRF attacks. We do not use
              third-party advertising trackers.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              5. Infrastructure &amp; Third-Party Services
            </h2>
            <p>
              Your data is processed securely using trusted infrastructure
              providers strictly for operating the platform: Vercel (web
              hosting), MongoDB Atlas (database storage), Google OAuth (optional
              sign-in), and server-side AI providers for question explanations
              (question text only — never your personal details).
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              6. Data Protection, Retention &amp; Your Rights
            </h2>
            <p>
              We follow the Nigeria Data Protection Act (NDPA) principles of
              data minimization, purpose limitation, and security. Passwords are
              salted and hashed with scrypt and are never stored in plain text.
              You may update your profile details at any time in Settings or
              request account deletion by contacting our support team.
            </p>
          </section>

          <section className="space-y-2 text-sm text-gray-700 leading-relaxed pt-2 border-t border-gray-100">
            <h2 className="text-base font-extrabold text-gray-900">
              7. Contact Us
            </h2>
            <p>
              For privacy inquiries or data deletion requests, contact{" "}
              <span className="font-semibold text-[#1d4ed8]">
                support@scrimmedu.com
              </span>
              .
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
