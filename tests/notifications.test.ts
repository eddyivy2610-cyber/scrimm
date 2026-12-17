import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createAnnouncementForAdmin,
  toggleAnnouncementForAdmin,
} from "../src/lib/admin-platform";
import { getNotificationsForViewer } from "../src/lib/notifications";
import {
  createUserAccount,
  markNotificationsReadForUser,
} from "../src/lib/user-store";

describe("Notifications & Platform Updates", () => {
  let tempDir = "";
  const prevUserStore = process.env.SCRIMM_DEV_STORE_FILE;
  const prevPlatformStore = process.env.SCRIMM_PLATFORM_STORE_FILE;
  const prevExamStore = process.env.SCRIMM_EXAM_STORE_FILE;
  const prevMongo = process.env.MONGODB_URI;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "scrimm-notifications-"));
    process.env.SCRIMM_DEV_STORE_FILE = path.join(tempDir, "users.json");
    process.env.SCRIMM_PLATFORM_STORE_FILE = path.join(tempDir, "platform.json");
    process.env.SCRIMM_EXAM_STORE_FILE = path.join(tempDir, "exams.json");
    delete process.env.MONGODB_URI;
  });

  afterEach(() => {
    if (prevUserStore === undefined) delete process.env.SCRIMM_DEV_STORE_FILE;
    else process.env.SCRIMM_DEV_STORE_FILE = prevUserStore;
    if (prevPlatformStore === undefined)
      delete process.env.SCRIMM_PLATFORM_STORE_FILE;
    else process.env.SCRIMM_PLATFORM_STORE_FILE = prevPlatformStore;
    if (prevExamStore === undefined) delete process.env.SCRIMM_EXAM_STORE_FILE;
    else process.env.SCRIMM_EXAM_STORE_FILE = prevExamStore;
    if (prevMongo === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prevMongo;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("delivers published student/all updates, excludes admin-only or unpublished notices, and persists read state", async () => {
    const student = await createUserAccount({
      fullName: "Chidinma Okafor",
      email: "chidinma.notif@gmail.com",
      password: "Password123!",
      displayName: "Chidinma N.",
    });

    const pubUpdate = await createAnnouncementForAdmin({
      adminId: "admin-1",
      title: "2015–2020 English Past Questions Added",
      body: "New Use of English past questions are now available in Practice Mode.",
      audience: "all",
    });

    await createAnnouncementForAdmin({
      adminId: "admin-1",
      title: "Internal Admin Maintenance Note",
      body: "Visible only to admins.",
      audience: "admins",
    });

    const draftNotice = await createAnnouncementForAdmin({
      adminId: "admin-1",
      title: "Unpublished Draft Notice",
      body: "Should not appear.",
      audience: "students",
      isPublished: false,
    });

    const beforeRead = await getNotificationsForViewer(student.id);
    expect(beforeRead.notifications).toHaveLength(1);
    expect(beforeRead.notifications[0].id).toBe(`ann:${pubUpdate.id}`);
    expect(beforeRead.notifications[0].read).toBe(false);
    expect(beforeRead.unreadCount).toBe(1);

    // Mark as read and verify unreadCount drops to 0
    await markNotificationsReadForUser(student.id, [
      beforeRead.notifications[0].id,
    ]);
    const afterRead = await getNotificationsForViewer(student.id);
    expect(afterRead.unreadCount).toBe(0);
    expect(afterRead.notifications[0].read).toBe(true);

    // Publish the second notice and verify unreadCount increments to 1
    await toggleAnnouncementForAdmin({
      adminId: "admin-1",
      announcementId: draftNotice.id,
      isPublished: true,
    });
    const afterPublish = await getNotificationsForViewer(student.id);
    expect(afterPublish.notifications).toHaveLength(2);
    expect(afterPublish.unreadCount).toBe(1);
  });
});
