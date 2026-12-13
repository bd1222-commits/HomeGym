import type { AdminRole } from "@/types/database";

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  moderator: "Moderator",
  content_manager: "Content Manager",
};

export const ADMIN_ROLE_LABELS_AR: Record<AdminRole, string> = {
  super_admin: "المسؤول الرئيسي",
  moderator: "مشرف المجتمع",
  content_manager: "مدير المحتوى",
};

export interface AdminPermissions {
  overview: boolean;
  users: boolean;
  subscriptions: boolean;
  payments: boolean;
  coupons: boolean;
  programs: boolean;
  workouts: boolean;
  challenges: boolean;
  notifications: boolean;
  community: boolean;
  cms: boolean;
  admins: boolean;
  auditLogs: boolean;
}

export function getPermissionsForRole(role: AdminRole): AdminPermissions {
  switch (role) {
    case "super_admin":
      return {
        overview: true,
        users: true,
        subscriptions: true,
        payments: true,
        coupons: true,
        programs: true,
        workouts: true,
        challenges: true,
        notifications: true,
        community: true,
        cms: true,
        admins: true,
        auditLogs: true,
      };
    case "moderator":
      return {
        overview: true,
        users: true,
        subscriptions: false,
        payments: false,
        coupons: false,
        programs: false,
        workouts: false,
        challenges: false,
        notifications: false,
        community: true,
        cms: false,
        admins: false,
        auditLogs: false,
      };
    case "content_manager":
      return {
        overview: false,
        users: false,
        subscriptions: false,
        payments: false,
        coupons: false,
        programs: true,
        workouts: true,
        challenges: true,
        notifications: false,
        community: false,
        cms: true,
        admins: false,
        auditLogs: false,
      };
  }
}

export function resolveAdminRole(
  profile: {
    is_admin?: boolean | null;
    admin_role?: string | null;
    is_banned?: boolean | null;
  } | null
): AdminRole | null {
  if (!profile || profile.is_banned) return null;
  if (
    profile.admin_role === "super_admin" ||
    profile.admin_role === "moderator" ||
    profile.admin_role === "content_manager"
  ) {
    return profile.admin_role;
  }
  if (profile.is_admin === true) {
    return "super_admin";
  }
  return null;
}

export function getDefaultAdminRouteForRole(role: AdminRole): string {
  if (role === "content_manager") return "/admin/programs";
  return "/admin";
}
