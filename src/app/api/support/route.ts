import { getAuthenticatedUser } from "@/lib/auth-guard";
import { assertSameOrigin, noStoreJson } from "@/lib/security";
import { createSupportReport } from "@/lib/support-store";
import {
  SUPPORT_REPORT_CATEGORIES,
  type SupportReportCategory,
} from "@/models/SupportReport";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const originError = assertSameOrigin(request);
  if (originError) return originError;

  const user = await getAuthenticatedUser();

  let body: {
    name?: string;
    email?: string;
    category?: string;
    subject?: string;
    message?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid request payload." }, { status: 400 });
  }

  const senderName = (
    user ? user.fullName || user.displayName : (body.name ?? "")
  ).trim();
  const senderEmail = (user ? user.email : (body.email ?? ""))
    .trim()
    .toLowerCase();
  const subject = (body.subject ?? "").trim();
  const message = (body.message ?? "").trim();
  const rawCategory = (body.category ?? "other") as SupportReportCategory;
  const category: SupportReportCategory = SUPPORT_REPORT_CATEGORIES.includes(
    rawCategory
  )
    ? rawCategory
    : "other";

  if (!senderName || senderName.length < 2) {
    return noStoreJson(
      { error: "Please enter your name." },
      { status: 400 }
    );
  }
  if (!senderEmail || !EMAIL_RE.test(senderEmail)) {
    return noStoreJson(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }
  if (!subject || subject.length < 4 || subject.length > 140) {
    return noStoreJson(
      { error: "Subject must be between 4 and 140 characters." },
      { status: 400 }
    );
  }
  if (!message || message.length < 10 || message.length > 2000) {
    return noStoreJson(
      { error: "Please describe your query or complaint (10–2000 characters)." },
      { status: 400 }
    );
  }

  try {
    const report = await createSupportReport({
      userId: user?.id ?? null,
      senderName,
      senderEmail,
      category,
      subject,
      message,
    });

    return noStoreJson(
      {
        ok: true,
        reportId: report.id,
        message: "Your query has been sent to Scrimm Educational support.",
      },
      { status: 201 }
    );
  } catch {
    return noStoreJson(
      { error: "Unable to submit your query right now. Please try again." },
      { status: 500 }
    );
  }
}
