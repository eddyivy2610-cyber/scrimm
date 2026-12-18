import type { Metadata } from "next";
import Link from "next/link";
import React from "react";
import { ScrimmLogoMark } from "@/components/ScrimmLogoMark";

export const metadata: Metadata = {
  title: "Terms of Service — Scrimm Educational",
  description:
    "Terms of Use and fair-play rules for Scrimm Educational CBT practice and ranked examinations.",
};

export default function TermsOfServicePage() {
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
              href="/privacy"
              className="text-gray-600 hover:text-[#2563eb] transition-colors"
            >
              Privacy Policy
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
              Legal &amp; Fair Play
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
              Terms of Service
            </h1>
            <p className="text-xs text-gray-500">
              Effective Date: December 17, 2026 · Platform: Scrimm Educational
            </p>
          </div>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              1. Acceptance of Terms
            </h2>
            <p>
              By accessing or creating an account on <strong>Scrimm Educational</strong>
              , you agree to these Terms of Service and our{" "}
              <Link
                href="/privacy"
                className="font-semibold text-[#2563eb] hover:underline"
              >
                Privacy Policy
              </Link>
              . If you are under 18, you confirm that you have permission from a
              parent or guardian to use this educational platform.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              2. Independent Educational Platform
            </h2>
            <p>
              Scrimm Educational is an independent Computer-Based Testing (CBT)
              preparation platform built to help candidates prepare for the
              Unified Tertiary Matriculation Examination (UTME). Scrimm Educational is{" "}
              <strong>not</strong> affiliated with, sponsored by, or officially
              endorsed by the Joint Admissions and Matriculation Board (JAMB).
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              3. Accounts &amp; Identity Rules
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                You must register using a real, verifiable email address.
                Disposable or temporary email addresses are not permitted.
              </li>
              <li>
                Impersonating administrators, staff, examiners, or other
                students using reserved names or misleading display names is
                prohibited.
              </li>
              <li>
                Each student may maintain only one account for ranked
                competitions. You are responsible for keeping your password
                confidential.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              4. Ranked Examinations &amp; Academic Integrity
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>One Official Attempt:</strong> Each candidate is
                permitted one official attempt per ranked examination (either
                the Morning or Evening sitting, never both).
              </li>
              <li>
                <strong>Server-Authoritative Timing &amp; Scoring:</strong> All
                timers, deadlines, auto-submissions, and scores are controlled
                exclusively by Scrimm Educational servers.
              </li>
              <li>
                <strong>Prohibited Conduct:</strong> Using multiple accounts,
                automated scripts, browser tampering, or sharing active ranked
                examination questions before an examination closes is strictly
                prohibited.
              </li>
              <li>
                <strong>Moderation:</strong> Authorized administrators may
                invalidate suspicious attempts (with a logged audit reason) or
                suspend accounts that violate fair-play rules.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              5. AI Explanations
            </h2>
            <p>
              AI explanations are provided strictly as a study aid in practice
              and post-examination review modes and are disabled during live
              mocks and open ranked examinations. While we review flagged
              discrepancies carefully, AI-generated explanations are
              informational and should be used alongside official syllabi and
              textbooks.
            </p>
          </section>

          <section className="space-y-2.5 text-sm text-gray-700 leading-relaxed">
            <h2 className="text-base font-extrabold text-gray-900">
              6. Service Availability &amp; Changes
            </h2>
            <p>
              We work to keep Scrimm Educational fast and reliable, including on mobile
              and low-bandwidth networks, but we may perform maintenance or
              update features and these terms as the platform grows. Continued
              use after updates constitutes acceptance of the revised terms.
            </p>
          </section>

          <section className="space-y-2 text-sm text-gray-700 leading-relaxed pt-2 border-t border-gray-100">
            <h2 className="text-base font-extrabold text-gray-900">
              7. Contact
            </h2>
            <p>
              Questions about these terms? Reach us at{" "}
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
