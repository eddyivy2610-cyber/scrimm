import { listAnnouncements } from "@/lib/admin-platform";
import { listRankedExamsWithWindows } from "@/lib/exam-store";
import { getReadNotificationIds } from "@/lib/user-store";

export type NotificationCategory = "update" | "exam" | "announcement";

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  createdAt: string;
  read: boolean;
  href?: string;
}

export async function getNotificationsForViewer(viewerUserId: string | null): Promise<{
  notifications: NotificationItem[];
  unreadCount: number;
}> {
  const [announcements, rankedExams, readIds] = await Promise.all([
    listAnnouncements({
      onlyPublished: true,
      audiences: ["all", "students"],
      limit: 25,
    }),
    listRankedExamsWithWindows(),
    viewerUserId ? getReadNotificationIds(viewerUserId) : Promise.resolve([]),
  ]);

  const readSet = new Set(readIds);
  const items: NotificationItem[] = [];

  // 1. Live Admin Updates & Platform Announcements
  for (const ann of announcements) {
    const id = `ann:${ann.id}`;
    items.push({
      id,
      title: ann.title,
      body: ann.body,
      category: "update",
      createdAt: ann.createdAt,
      read: readSet.has(id),
    });
  }

  // 2. Open or Upcoming Ranked Exams
  const nowMs = Date.now();
  for (const { exam, windows } of rankedExams) {
    if (exam.status !== "open" && exam.status !== "scheduled") continue;
    const hasActiveOrUpcomingWindow = windows.some(
      (w) =>
        w.status !== "cancelled" &&
        w.status !== "closed" &&
        new Date(w.closesAt).getTime() > nowMs
    );
    if (!hasActiveOrUpcomingWindow) continue;

    const isOpenNow = windows.some(
      (w) =>
        w.status !== "cancelled" &&
        w.status !== "closed" &&
        new Date(w.opensAt).getTime() <= nowMs &&
        new Date(w.closesAt).getTime() > nowMs
    );

    const id = `exam:${exam.id}:${isOpenNow ? "open" : "scheduled"}`;
    items.push({
      id,
      title: isOpenNow
        ? `Ranked Exam Open: ${exam.title}`
        : `Upcoming Ranked Exam: ${exam.title}`,
      body: isOpenNow
        ? `A sitting is currently open (${exam.durationMinutes} min). Compete now to appear on the Official Leaderboard.`
        : `Scheduled ${exam.category === "full_mock" ? "Full Mock" : exam.subject ?? "Subject"} ranked exam (${exam.durationMinutes} min). Check the leaderboard countdown for sitting times.`,
      category: "exam",
      createdAt: exam.createdAt,
      read: readSet.has(id),
      href: "/leaderboard",
    });
  }

  items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const unreadCount = items.filter((n) => !n.read).length;
  return { notifications: items.slice(0, 30), unreadCount };
}
