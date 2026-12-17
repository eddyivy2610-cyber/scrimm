export const ADMIN_ROLES = [
  "super_admin",
  "academic_admin",
  "examination_admin",
  "moderator",
  "analyst",
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export type AdminPermission =
  | "view_dashboard"
  | "manage_subjects"
  | "manage_questions"
  | "manage_exams"
  | "manage_schedule"
  | "manage_leaderboards"
  | "monitor_attempts"
  | "invalidate_attempts"
  | "manage_students"
  | "manage_admins"
  | "view_analytics"
  | "manage_announcements"
  | "manage_ai_config"
  | "manage_settings"
  | "view_audit_logs";

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  academic_admin: "Academic Admin",
  examination_admin: "Examination Admin",
  moderator: "Moderator",
  analyst: "Analyst",
};

export const ADMIN_ROLE_DESCRIPTIONS: Record<AdminRole, string> = {
  super_admin: "Full platform control including permissions, settings, and scoring rules.",
  academic_admin: "Subjects, question bank, practice exams, and full mock configuration.",
  examination_admin: "Ranked examinations, morning/evening schedules, and live monitoring.",
  moderator: "Student moderation, user/AI reports, and attempt invalidation.",
  analyst: "Read-only overview, analytics, leaderboards, and audit logs.",
};

const ROLE_PERMISSIONS: Record<AdminRole, readonly AdminPermission[]> = {
  super_admin: [
    "view_dashboard",
    "manage_subjects",
    "manage_questions",
    "manage_exams",
    "manage_schedule",
    "manage_leaderboards",
    "monitor_attempts",
    "invalidate_attempts",
    "manage_students",
    "manage_admins",
    "view_analytics",
    "manage_announcements",
    "manage_ai_config",
    "manage_settings",
    "view_audit_logs",
  ],
  academic_admin: [
    "view_dashboard",
    "manage_subjects",
    "manage_questions",
    "manage_exams",
    "view_analytics",
    "view_audit_logs",
  ],
  examination_admin: [
    "view_dashboard",
    "manage_exams",
    "manage_schedule",
    "manage_leaderboards",
    "monitor_attempts",
    "invalidate_attempts",
    "view_analytics",
    "view_audit_logs",
  ],
  moderator: [
    "view_dashboard",
    "monitor_attempts",
    "invalidate_attempts",
    "manage_students",
    "manage_announcements",
    "view_audit_logs",
  ],
  analyst: [
    "view_dashboard",
    "manage_leaderboards",
    "view_analytics",
    "view_audit_logs",
  ],
};

export function hasAdminPermission(
  adminRole: AdminRole | null | undefined,
  permission: AdminPermission
): boolean {
  const effectiveRole: AdminRole = adminRole ?? "super_admin";
  return ROLE_PERMISSIONS[effectiveRole].includes(permission);
}
