import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Award,
  Calendar,
  Clock,
  Crown,
  Dumbbell,
  Flame,
  Ruler,
  Shield,
  Sparkles,
  Zap,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { NotificationBell } from "@/components/NotificationBell";
import { ProfileSettingsForm } from "@/components/ProfileSettingsForm";
import { SignOutButton } from "@/components/SignOutButton";
import { getRankInfo } from "@/lib/ranks";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "حسابي والإعدادات",
  description: "إحصائياتك وإعدادات خطتك الشخصية في HomeGym.",
};

export default async function ProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/auth");
  }

  const [{ data: profileData }, { data: earnedAchRows }, { count: totalAchCount }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("user_achievements")
        .select("earned_at, achievements(id, title, xp_reward)")
        .eq("user_id", user.id)
        .order("earned_at", { ascending: false })
        .limit(6),
      supabase
        .from("achievements")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true),
    ]);

  const profile: Profile = (profileData as Profile | null) ?? {
    id: user.id,
    display_name: user.email?.split("@")[0] ?? "بطل HomeGym",
    track: "muscle",
    level: "beginner",
    daily_minutes: 15,
    weekly_days: 4,
    safety_tags: [],
    current_day: 1,
    current_streak: 0,
    longest_streak: 0,
    last_workout_date: null,
    total_minutes: 0,
    total_workouts: 0,
    xp: 0,
    is_pro: false,
    is_admin: false,
    onboarding_completed: false,
    created_at: new Date().toISOString(),
  };

  const rankInfo = getRankInfo(profile.xp);

  return (
    <main className="mx-auto w-full max-w-lg space-y-5 px-5 py-5 sm:px-6 sm:py-7">
      <header className="flex items-center justify-between">
        <BrandLogo href="/dashboard" compact />
        <div className="flex items-center gap-2">
          <NotificationBell userId={user.id} />
          <SignOutButton />
        </div>
      </header>

      {/* Plan Status Banner */}
      <section className="flex items-center justify-between gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 sm:p-5">
        <div className="space-y-1">
          <p className="text-xs text-[#9CA3AF]">حالة الباقة</p>
          <div className="flex items-center gap-2">
            <h1 className="font-heading text-lg font-extrabold text-white">
              {profile.is_pro ? "HomeGym PRO" : "الخطة المجانية"}
            </h1>
            {profile.is_pro && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#C8FF00] px-2 py-0.5 text-[11px] font-bold text-[#0E1117]">
                <Crown className="h-3 w-3" />
                مفعّلة
              </span>
            )}
          </div>
        </div>

        {!profile.is_pro && (
          <Link
            href="/pricing"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#C8FF00] px-3.5 text-xs font-bold text-[#0E1117]"
          >
            <Crown className="h-3.5 w-3.5" />
            <span>ترقية إلى PRO</span>
          </Link>
        )}
      </section>

      {/* Stats Grid */}
      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-[#9CA3AF]">أطول شعلة</span>
            <Flame className="h-4 w-4 text-[#FF6B00]" />
          </div>
          <p className="font-numeric text-2xl font-extrabold text-white">
            {profile.longest_streak}
          </p>
          <p className="mt-0.5 text-[11px] text-[#9CA3AF]">أيام متتالية</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-[#9CA3AF]">إجمالي الجلسات</span>
            <Dumbbell className="h-4 w-4 text-[#C8FF00]" />
          </div>
          <p className="font-numeric text-2xl font-extrabold text-white">
            {profile.total_workouts}
          </p>
          <p className="mt-0.5 text-[11px] text-[#9CA3AF]">جلسة مكتملة</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-[#9CA3AF]">إجمالي الدقائق</span>
            <Clock className="h-4 w-4 text-[#C8FF00]" />
          </div>
          <p className="font-numeric text-2xl font-extrabold text-white">
            {profile.total_minutes}
          </p>
          <p className="mt-0.5 text-[11px] text-[#9CA3AF]">دقيقة تدريب</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-[#9CA3AF]">النقاط والرتبة</span>
            <Zap className="h-4 w-4 text-[#C8FF00]" />
          </div>
          <p className="font-numeric text-2xl font-extrabold text-[#C8FF00]">
            {profile.xp}
          </p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-white">
            <Sparkles className="h-3 w-3 text-[#C8FF00]" />
            <span>{rankInfo.title}</span>
          </p>
        </div>
      </section>

      {/* Achievements & Private Tracking Strip */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#C8FF00]" />
            <h2 className="font-heading text-sm font-bold text-white">
              شاراتك المكتسبة ({earnedAchRows?.length ?? 0} /{" "}
              {totalAchCount ?? 0})
            </h2>
          </div>
          <Link
            href="/achievements"
            className="text-xs font-semibold text-[#C8FF00] hover:underline"
          >
            عرض الكل
          </Link>
        </div>

        {earnedAchRows && earnedAchRows.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {earnedAchRows.map((row, idx) => {
              const joined = (
                row as {
                  achievements?:
                    | { title?: string }
                    | Array<{ title?: string }>
                    | null;
                }
              ).achievements;
              const title = Array.isArray(joined)
                ? joined[0]?.title
                : joined?.title;
              if (!title) return null;
              return (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 px-2.5 py-1 text-[11px] font-bold text-[#C8FF00]"
                >
                  <Award className="h-3 w-3" />
                  {title}
                </span>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-[#9CA3AF]">
            أكمل تمارينك لفتح الشارات والإنجازات تلقائياً.
          </p>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <Link
            href="/progress"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#0E1117] px-3 py-2.5 text-xs font-semibold text-white hover:border-[#C8FF00]/40"
          >
            <Ruler className="h-3.5 w-3.5 text-[#C8FF00]" />
            القياسات الخاصة
          </Link>
          <Link
            href="/calendar"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#0E1117] px-3 py-2.5 text-xs font-semibold text-white hover:border-[#C8FF00]/40"
          >
            <Calendar className="h-3.5 w-3.5 text-[#C8FF00]" />
            التقويم التدريبي
          </Link>
        </div>
      </section>

      {/* Editable Settings Form */}
      <ProfileSettingsForm profile={profile} />

      {/* Admin Link ONLY when server-verified email matches bdallhdkyk22@gmail.com */}
      {(user.email ?? "").trim().toLowerCase() === "bdallhdkyk22@gmail.com" && (
        <Link
          href="/admin/login"
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 text-xs font-bold text-[#C8FF00] transition-colors hover:bg-[#C8FF00] hover:text-[#0E1117]"
        >
          <Shield className="h-4 w-4" />
          <span>لوحة الإدارة</span>
        </Link>
      )}
    </main>
  );
}
