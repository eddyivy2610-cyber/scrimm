import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { connectDB } from "@/lib/db";
import { appendAuditLog } from "@/lib/exam-store";
import {
  SUPPORT_REPORT_CATEGORIES,
  SupportReport,
  type SupportReportCategory,
  type SupportReportStatus,
} from "@/models/SupportReport";

export interface StoredSupportReport {
  id: string;
  userId: string | null;
  senderName: string;
  senderEmail: string;
  category: SupportReportCategory;
  subject: string;
  message: string;
  status: SupportReportStatus;
  adminNote: string;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

function isDbConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim());
}

function getDevReportsPath(): string {
  const override = process.env.SCRIMM_DEV_SUPPORT_FILE?.trim();
  if (override) return override;
  return path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    ".scrimm-dev",
    "support-reports.json"
  );
}

function readDevReports(): StoredSupportReport[] {
  const filePath = getDevReportsPath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) return [];
  try {
    const parsed = JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8")
    );
    return Array.isArray(parsed) ? (parsed as StoredSupportReport[]) : [];
  } catch {
    return [];
  }
}

function writeDevReports(items: StoredSupportReport[]): void {
  const filePath = getDevReportsPath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
  fs.writeFileSync(
    /*turbopackIgnore: true*/ filePath,
    JSON.stringify(items, null, 2),
    "utf8"
  );
}

function toIso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString();
  return String(d);
}

function mapMongoReport(doc: Record<string, unknown>): StoredSupportReport {
  const rawCat = String(doc.category ?? "other") as SupportReportCategory;
  return {
    id: String(doc._id),
    userId: typeof doc.userId === "string" ? doc.userId : null,
    senderName: String(doc.senderName ?? "Student"),
    senderEmail: String(doc.senderEmail ?? ""),
    category: SUPPORT_REPORT_CATEGORIES.includes(rawCat) ? rawCat : "other",
    subject: String(doc.subject ?? ""),
    message: String(doc.message ?? ""),
    status: (doc.status as SupportReportStatus) ?? "open",
    adminNote: String(doc.adminNote ?? ""),
    resolvedBy: typeof doc.resolvedBy === "string" ? doc.resolvedBy : null,
    resolvedAt: toIso(doc.resolvedAt as Date | null),
    createdAt: toIso(doc.createdAt as Date) ?? new Date().toISOString(),
  };
}

export async function createSupportReport(input: {
  userId: string | null;
  senderName: string;
  senderEmail: string;
  category: SupportReportCategory;
  subject: string;
  message: string;
}): Promise<StoredSupportReport> {
  const cleanCategory: SupportReportCategory = SUPPORT_REPORT_CATEGORIES.includes(
    input.category
  )
    ? input.category
    : "other";

  if (isDbConfigured()) {
    await connectDB();
    const doc = await SupportReport.create({
      userId: input.userId,
      senderName: input.senderName.trim(),
      senderEmail: input.senderEmail.trim().toLowerCase(),
      category: cleanCategory,
      subject: input.subject.trim(),
      message: input.message.trim(),
      status: "open",
      adminNote: "",
      resolvedBy: null,
      resolvedAt: null,
    });
    return mapMongoReport(doc.toObject() as unknown as Record<string, unknown>);
  }

  const items = readDevReports();
  const created: StoredSupportReport = {
    id: crypto.randomUUID(),
    userId: input.userId,
    senderName: input.senderName.trim(),
    senderEmail: input.senderEmail.trim().toLowerCase(),
    category: cleanCategory,
    subject: input.subject.trim(),
    message: input.message.trim(),
    status: "open",
    adminNote: "",
    resolvedBy: null,
    resolvedAt: null,
    createdAt: new Date().toISOString(),
  };
  items.unshift(created);
  writeDevReports(items);
  return created;
}

export async function listSupportReports(
  status?: SupportReportStatus | "all",
  limit = 100
): Promise<StoredSupportReport[]> {
  if (isDbConfigured()) {
    await connectDB();
    const query =
      status && status !== "all" ? { status } : {};
    const docs = await SupportReport.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return docs.map((d) =>
      mapMongoReport(d as unknown as Record<string, unknown>)
    );
  }

  const items = readDevReports();
  const filtered =
    status && status !== "all"
      ? items.filter((r) => r.status === status)
      : items;
  return filtered.slice(0, limit);
}

export async function updateSupportReportStatus(input: {
  id: string;
  status: "resolved" | "dismissed";
  adminId: string;
  adminNote?: string;
}): Promise<StoredSupportReport | null> {
  const now = new Date();
  const note = (input.adminNote ?? "").trim();

  if (isDbConfigured()) {
    await connectDB();
    const updated = await SupportReport.findByIdAndUpdate(
      input.id,
      {
        $set: {
          status: input.status,
          adminNote: note,
          resolvedBy: input.adminId,
          resolvedAt: now,
        },
      },
      { returnDocument: "after" }
    ).lean();
    if (!updated) return null;

    await appendAuditLog({
      adminId: input.adminId,
      action: "support_report_updated",
      targetType: "support_report",
      targetId: input.id,
      reason: note || `Marked support report ${input.status}`,
      after: { status: input.status },
    });

    return mapMongoReport(updated as unknown as Record<string, unknown>);
  }

  const items = readDevReports();
  const idx = items.findIndex((r) => r.id === input.id);
  if (idx < 0) return null;
  items[idx] = {
    ...items[idx],
    status: input.status,
    adminNote: note,
    resolvedBy: input.adminId,
    resolvedAt: now.toISOString(),
  };
  writeDevReports(items);

  await appendAuditLog({
    adminId: input.adminId,
    action: "support_report_updated",
    targetType: "support_report",
    targetId: input.id,
    reason: note || `Marked support report ${input.status}`,
    after: { status: input.status },
  });

  return items[idx];
}
