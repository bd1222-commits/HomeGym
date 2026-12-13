"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  Bell,
  CalendarRange,
  CreditCard,
  Crown,
  Dumbbell,
  FileText,
  History,
  Loader2,
  LogOut,
  Menu,
  MessageSquareWarning,
  Shield,
  ShieldCheck,
  Tag,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import {
  ADMIN_ROLE_LABELS,
  type AdminPermissions,
} from "@/lib/admin/roles";
import { createClient } from "@/lib/supabase/client";
import type { AdminRole } from "@/types/database";

interface AdminShellProps {
  displayName: string;
  role: AdminRole;
  permissions: AdminPermissions;
  children: React.ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  allowed: boolean;
  exact?: boolean;
}

export function AdminShell({
  displayName,
  role,
  permissions,
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const navItems: NavItem[] = [
    {
      href: "/admin",
      label: "لوحة القيادة",
      icon: BarChart3,
      allowed: permissions.overview,
      exact: true,
    },
    {
      href: "/admin/users",
      label: "المستخدمون",
      icon: Users,
      allowed: permissions.users,
    },
    {
      href: "/admin/subscriptions",
      label: "الاشتراكات",
      icon: Crown,
      allowed: permissions.subscriptions,
    },
    {
      href: "/admin/payments",
      label: "المدفوعات",
      icon: CreditCard,
      allowed: permissions.payments,
    },
    {
      href: "/admin/coupons",
      label: "كوبونات الخصم",
      icon: Tag,
      allowed: permissions.coupons,
    },
    {
      href: "/admin/training",
      label: "إدارة نظام التدريب",
      icon: Dumbbell,
      allowed: permissions.workouts,
    },
    {
      href: "/admin/programs",
      label: "البرامج التدريبية",
      icon: CalendarRange,
      allowed: permissions.programs,
    },
    {
      href: "/admin/workouts",
      label: "الجلسات والتمارين",
      icon: Dumbbell,
      allowed: permissions.workouts,
    },
    {
      href: "/admin/challenges",
      label: "التحديات الشهرية",
      icon: Trophy,
      allowed: permissions.challenges,
    },
    {
      href: "/admin/notifications",
      label: "مركز الإشعارات",
      icon: Bell,
      allowed: permissions.notifications,
    },
    {
      href: "/admin/community",
      label: "إدارة المجتمع",
      icon: MessageSquareWarning,
      allowed: permissions.community,
    },
    {
      href: "/admin/cms",
      label: "إدارة صفحة الهبوط",
      icon: FileText,
      allowed: permissions.cms,
    },
    {
      href: "/admin/admins",
      label: "الصلاحيات والمسؤولون",
      icon: ShieldCheck,
      allowed: permissions.admins,
    },
    {
      href: "/admin/audit-logs",
      label: "سجل العمليات",
      icon: History,
      allowed: permissions.auditLogs,
    },
  ].filter((item) => item.allowed);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      router.replace("/admin/login");
      router.refresh();
    }
  };

  const renderLinks = (onNavigate?: () => void) => (
    <nav className="space-y-1" aria-label="قائمة الإدارة">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
              active
                ? "bg-[#C8FF00] text-[#0E1117]"
                : "text-[#9CA3AF] hover:bg-white/5 hover:text-white"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/10 bg-[#1A1F29]/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="فتح قائمة الإدارة"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#0E1117] text-white"
          >
            <Menu className="h-5 w-5" />
          </button>
          <BrandLogo href="/admin" compact />
        </div>

        <span className="rounded-xl bg-[#C8FF00]/15 px-2.5 py-1 text-[11px] font-bold text-[#C8FF00]">
          {ADMIN_ROLE_LABELS[role]}
        </span>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col justify-between border-l border-white/10 bg-[#1A1F29] p-4 overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <BrandLogo href="/admin" compact />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl p-1.5 text-[#9CA3AF] hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3">
                <p className="font-heading text-xs font-bold text-white">
                  {displayName}
                </p>
                <p className="mt-0.5 text-[11px] text-[#C8FF00]">
                  {ADMIN_ROLE_LABELS[role]}
                </p>
              </div>
              {renderLinks(() => setMobileOpen(false))}
            </div>

            <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
              <Link
                href="/dashboard"
                className="flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0E1117] text-xs font-semibold text-white"
              >
                <ArrowRight className="h-4 w-4" />
                <span>العودة للتطبيق</span>
              </Link>
              <button
                type="button"
                disabled={signingOut}
                onClick={handleSignOut}
                className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 text-xs font-semibold text-red-200"
              >
                {signingOut ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogOut className="h-4 w-4" />
                )}
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop + Main Layout */}
      <div className="mx-auto flex max-w-7xl">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col justify-between overflow-y-auto border-l border-white/10 bg-[#1A1F29] p-4 lg:flex">
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <BrandLogo href="/admin" compact />
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#C8FF00] px-2 py-0.5 text-[10px] font-bold text-[#0E1117]">
                <Shield className="h-3 w-3" />
                Admin
              </span>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3">
              <p className="font-heading truncate text-xs font-bold text-white">
                {displayName}
              </p>
              <p className="mt-1 text-[11px] font-medium text-[#C8FF00]">
                {ADMIN_ROLE_LABELS[role]}
              </p>
            </div>

            {renderLinks()}
          </div>

          <div className="mt-6 space-y-2 border-t border-white/10 pt-4">
            <Link
              href="/dashboard"
              className="flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0E1117] text-xs font-semibold text-white transition-colors hover:border-[#C8FF00]/50"
            >
              <ArrowRight className="h-4 w-4" />
              <span>التطبيق</span>
            </Link>
            <button
              type="button"
              disabled={signingOut}
              onClick={handleSignOut}
              className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 text-xs font-semibold text-red-200 transition-colors hover:bg-red-500/20 disabled:opacity-60"
            >
              {signingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
