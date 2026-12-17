import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { appendAuditLog } from "@/lib/exam-store";

export interface StoredSubject {
  id: string;
  name: string;
  code: string;
  field: "all" | "science" | "arts" | "commercial";
  isCompulsory: boolean;
  isArchived: boolean;
  description: string;
  createdAt: string;
}

export interface StoredAnnouncement {
  id: string;
  title: string;
  body: string;
  audience: "all" | "students" | "admins";
  isPublished: boolean;
  createdBy: string;
  createdAt: string;
}

export interface PlatformConfig {
  practiceInstantFeedbackDefault: boolean;
  practiceDefaultCount: number;
  mockDurationMinutes: number;
  mockEnglishCount: number;
  mockElectiveCount: number;
  mockMaxSubjects: number;
  aiEnabledInPractice: boolean;
  aiEnabledInReview: boolean;
  aiRateLimitPer15Min: number;
  allowPublicRegistration: boolean;
  maintenanceMode: boolean;
  updatedAt: string;
}

interface PlatformStoreData {
  subjects: StoredSubject[];
  announcements: StoredAnnouncement[];
  config: PlatformConfig;
}

const DEFAULT_SUBJECTS: StoredSubject[] = [
  {
    id: "subj-english",
    name: "English",
    code: "ENG",
    field: "all",
    isCompulsory: true,
    isArchived: false,
    description: "Use of English — compulsory for all JAMB UTME candidates.",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "subj-mathematics",
    name: "Mathematics",
    code: "MTH",
    field: "science",
    isCompulsory: false,
    isArchived: false,
    description: "Algebra, geometry, calculus, trigonometry, and statistics.",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "subj-physics",
    name: "Physics",
    code: "PHY",
    field: "science",
    isCompulsory: false,
    isArchived: false,
    description: "Mechanics, waves, optics, electricity, and modern physics.",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "subj-chemistry",
    name: "Chemistry",
    code: "CHM",
    field: "science",
    isCompulsory: false,
    isArchived: false,
    description: "Physical, inorganic, and organic chemistry.",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "subj-biology",
    name: "Biology",
    code: "BIO",
    field: "science",
    isCompulsory: false,
    isArchived: false,
    description: "Cell biology, genetics, ecology, and human physiology.",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

const DEFAULT_CONFIG: PlatformConfig = {
  practiceInstantFeedbackDefault: true,
  practiceDefaultCount: 40,
  mockDurationMinutes: 120,
  mockEnglishCount: 60,
  mockElectiveCount: 40,
  mockMaxSubjects: 4,
  aiEnabledInPractice: true,
  aiEnabledInReview: true,
  aiRateLimitPer15Min: 20,
  allowPublicRegistration: true,
  maintenanceMode: false,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function getPlatformStorePath(): string {
  const override = process.env.SCRIMM_PLATFORM_STORE_FILE?.trim();
  if (override) return override;
  return path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    ".next",
    "scrimm-platform.json"
  );
}

function readPlatformStore(): PlatformStoreData {
  const filePath = getPlatformStorePath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return {
      subjects: [...DEFAULT_SUBJECTS],
      announcements: [],
      config: { ...DEFAULT_CONFIG },
    };
  }
  try {
    const parsed = JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8")
    ) as Partial<PlatformStoreData>;
    return {
      subjects:
        Array.isArray(parsed.subjects) && parsed.subjects.length > 0
          ? parsed.subjects
          : [...DEFAULT_SUBJECTS],
      announcements: Array.isArray(parsed.announcements)
        ? parsed.announcements
        : [],
      config: { ...DEFAULT_CONFIG, ...(parsed.config ?? {}) },
    };
  } catch {
    return {
      subjects: [...DEFAULT_SUBJECTS],
      announcements: [],
      config: { ...DEFAULT_CONFIG },
    };
  }
}

function writePlatformStore(data: PlatformStoreData): void {
  const filePath = getPlatformStorePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
  fs.writeFileSync(
    /*turbopackIgnore: true*/ filePath,
    JSON.stringify(data, null, 2),
    "utf8"
  );
}

export function getPlatformSnapshot(): PlatformStoreData {
  return readPlatformStore();
}

export async function createSubjectForAdmin(input: {
  adminId: string;
  name: string;
  code: string;
  field: StoredSubject["field"];
  isCompulsory?: boolean;
  description?: string;
}): Promise<StoredSubject> {
  const store = readPlatformStore();
  const name = input.name.trim();
  if (!name) throw new Error("Subject name is required.");
  if (
    store.subjects.some((s) => s.name.toLowerCase() === name.toLowerCase())
  ) {
    throw new Error(`Subject "${name}" already exists.`);
  }

  const subject: StoredSubject = {
    id: crypto.randomUUID(),
    name,
    code: (input.code.trim() || name.slice(0, 3)).toUpperCase(),
    field: input.field,
    isCompulsory: Boolean(input.isCompulsory),
    isArchived: false,
    description: input.description?.trim() ?? "",
    createdAt: new Date().toISOString(),
  };

  store.subjects.push(subject);
  writePlatformStore(store);

  await appendAuditLog({
    adminId: input.adminId,
    action: "CREATE_SUBJECT",
    targetType: "Subject",
    targetId: subject.id,
    reason: `Created subject "${subject.name}"`,
    after: subject,
  });

  return subject;
}

export async function updateSubjectForAdmin(input: {
  adminId: string;
  subjectId: string;
  patch: Partial<
    Pick<
      StoredSubject,
      "name" | "code" | "field" | "isCompulsory" | "isArchived" | "description"
    >
  >;
}): Promise<StoredSubject | null> {
  const store = readPlatformStore();
  const idx = store.subjects.findIndex((s) => s.id === input.subjectId);
  if (idx < 0) return null;

  const before = store.subjects[idx];
  const updated: StoredSubject = {
    ...before,
    ...(input.patch.name !== undefined ? { name: input.patch.name.trim() } : {}),
    ...(input.patch.code !== undefined
      ? { code: input.patch.code.trim().toUpperCase() }
      : {}),
    ...(input.patch.field !== undefined ? { field: input.patch.field } : {}),
    ...(input.patch.isCompulsory !== undefined
      ? { isCompulsory: Boolean(input.patch.isCompulsory) }
      : {}),
    ...(input.patch.isArchived !== undefined
      ? { isArchived: Boolean(input.patch.isArchived) }
      : {}),
    ...(input.patch.description !== undefined
      ? { description: input.patch.description.trim() }
      : {}),
  };

  store.subjects[idx] = updated;
  writePlatformStore(store);

  await appendAuditLog({
    adminId: input.adminId,
    action:
      input.patch.isArchived !== undefined &&
      Object.keys(input.patch).length === 1
        ? updated.isArchived
          ? "ARCHIVE_SUBJECT"
          : "RESTORE_SUBJECT"
        : "UPDATE_SUBJECT",
    targetType: "Subject",
    targetId: updated.id,
    reason: `Updated subject "${updated.name}"`,
    before,
    after: updated,
  });

  return updated;
}

export async function createAnnouncementForAdmin(input: {
  adminId: string;
  title: string;
  body: string;
  audience: StoredAnnouncement["audience"];
  isPublished?: boolean;
}): Promise<StoredAnnouncement> {
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title || !body) {
    throw new Error("Announcement title and message are required.");
  }

  const store = readPlatformStore();
  const item: StoredAnnouncement = {
    id: crypto.randomUUID(),
    title,
    body,
    audience: input.audience,
    isPublished: input.isPublished ?? true,
    createdBy: input.adminId,
    createdAt: new Date().toISOString(),
  };
  store.announcements.unshift(item);
  writePlatformStore(store);

  await appendAuditLog({
    adminId: input.adminId,
    action: "CREATE_ANNOUNCEMENT",
    targetType: "Announcement",
    targetId: item.id,
    reason: `Published announcement "${item.title}"`,
    after: item,
  });

  return item;
}

export async function toggleAnnouncementForAdmin(input: {
  adminId: string;
  announcementId: string;
  isPublished: boolean;
}): Promise<StoredAnnouncement | null> {
  const store = readPlatformStore();
  const idx = store.announcements.findIndex(
    (a) => a.id === input.announcementId
  );
  if (idx < 0) return null;
  store.announcements[idx].isPublished = input.isPublished;
  writePlatformStore(store);

  await appendAuditLog({
    adminId: input.adminId,
    action: input.isPublished
      ? "PUBLISH_ANNOUNCEMENT"
      : "UNPUBLISH_ANNOUNCEMENT",
    targetType: "Announcement",
    targetId: input.announcementId,
    reason: `${input.isPublished ? "Published" : "Unpublished"} announcement`,
  });

  return store.announcements[idx];
}

export async function updatePlatformConfigForAdmin(input: {
  adminId: string;
  patch: Partial<Omit<PlatformConfig, "updatedAt">>;
  reason?: string;
}): Promise<PlatformConfig> {
  const store = readPlatformStore();
  const before = store.config;
  const next: PlatformConfig = {
    ...before,
    ...input.patch,
    updatedAt: new Date().toISOString(),
  };
  store.config = next;
  writePlatformStore(store);

  await appendAuditLog({
    adminId: input.adminId,
    action: "UPDATE_PLATFORM_CONFIG",
    targetType: "PlatformConfig",
    targetId: "global",
    reason: input.reason?.trim() || "Updated platform configuration",
    before,
    after: next,
  });

  return next;
}
