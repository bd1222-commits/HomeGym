"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarRange,
  Check,
  Clock,
  Crown,
  Dumbbell,
  Flame,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  Shield,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { NotificationBell } from "@/components/NotificationBell";
import { PwaInstallBanner } from "@/components/PwaInstallBanner";
import {
  LEVEL_LABELS,
  SAFETY_TAG_LABELS,
  TRACK_SHORT_LABELS,
} from "@/lib/onboarding";
import { getRankInfo } from "@/lib/ranks";
import {
  canAccessWorkoutDay,
  formatArabicDaysRemaining,
  formatArabicHoursRemaining,
  FREE_MESSAGES_LIMIT,
  getProPlanById,
  getSubscriptionAccessState,
  type SubscriptionAccessState,
} from "@/lib/subscriptions";
import {
  getDurationForLevel,
} from "@/lib/training/constants";
import {
  DEFAULT_WORKOUT_COVERS,
  getWorkoutCoverKey,
  resolveWorkoutCoverUrl,
  WORKOUT_COVER_SPECS,
  type WorkoutCoverKey,
  type WorkoutCoverOverrides,
} from "@/lib/training/workoutCovers";
import { createClient } from "@/lib/supabase/client";
import type {
  FitnessLevel,
  Profile,
  Program,
  ProgramDay,
  SafetyTag,
  Track,
  TrainingDuration,
  UserProgram,
  Workout,
} from "@/types/database";

interface DashboardViewProps {
  profile: Profile;
  accessState?: SubscriptionAccessState;
  fallbackDisplayName: string;
  workouts: Workout[];
  activeProgram?: Program | null;
  activeEnrollment?: UserProgram | null;
  activeProgramDays?: ProgramDay[];
  programDaysByTrackLevel?: Record<string, ProgramDay[]>;
  dayExerciseCountByProgramDayId?: Record<string, number>;
  announcementBanner?: {
    enabled: boolean;
    text: string;
    cta_label: string;
    cta_href: string;
  };
  welcomeMessage?: string;
  workoutCovers?: WorkoutCoverOverrides;
  programThumbnails?: Partial<Record<WorkoutCoverKey, string>>;
  showAdminPortalButton?: boolean;
}

function findTodayWorkout(workouts: Workout[], currentDay: number): Workout | null {
  if (workouts.length === 0) return null;
  const exact = workouts.find((w) => w.day_number === currentDay);
  if (exact) return exact;

  // Fall back to the closest available day in that track (preferring earlier/latest <= currentDay on ties)
  return workouts.reduce((closest, candidate) => {
    const closestDiff = Math.abs(closest.day_number - currentDay);
    const candidateDiff = Math.abs(candidate.day_number - currentDay);
    if (candidateDiff < closestDiff) return candidate;
    if (candidateDiff === closestDiff && candidate.day_number < closest.day_number) {
      return candidate;
    }
    return closest;
  }, workouts[0]);
}

export function DashboardView({
  profile,
  accessState: propAccessState,
  fallbackDisplayName,
  workouts,
  activeProgram,
  activeEnrollment,
  activeProgramDays = [],
  programDaysByTrackLevel = {},
  dayExerciseCountByProgramDayId = {},
  announcementBanner,
  welcomeMessage,
  workoutCovers,
  programThumbnails,
  showAdminPortalButton = false,
}: DashboardViewProps) {
  const accessState = useMemo(
    () => propAccessState ?? getSubscriptionAccessState(profile),
    [propAccessState, profile]
  );
  const proPlanMeta = getProPlanById(accessState.proPlan);
  const router = useRouter();
  const [activeTrack, setActiveTrack] = useState<Track>(profile.track ?? "muscle");
  const [activeLevel, setActiveLevel] = useState<FitnessLevel>(
    profile.level ?? "beginner"
  );
  const selectedDuration: TrainingDuration = getDurationForLevel(activeLevel);
  const [switchingLevel, setSwitchingLevel] = useState<FitnessLevel | null>(null);
  const [switchingTrack, setSwitchingTrack] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);

  const displayName = profile.display_name?.trim() || fallbackDisplayName;
  const effectiveProgramDayNumber =
    activeEnrollment?.current_day ?? Math.max(1, profile.current_day ?? 1);
  const currentDay = Math.max(1, profile.current_day ?? 1);
  const rankInfo = getRankInfo(profile.xp);

  const currentTrackLevelDays = useMemo(() => {
    const key = getWorkoutCoverKey(activeTrack, activeLevel);
    const list = programDaysByTrackLevel[key];
    if (list && list.length > 0) return list;
    if (
      activeProgram &&
      activeProgram.track === activeTrack &&
      activeProgram.level === activeLevel
    ) {
      return activeProgramDays;
    }
    return [];
  }, [programDaysByTrackLevel, activeTrack, activeLevel, activeProgram, activeProgramDays]);

  const activeProgramDay = useMemo(() => {
    if (currentTrackLevelDays.length > 0) {
      return (
        currentTrackLevelDays.find((d) => d.day_number === currentDay) ??
        currentTrackLevelDays.find(
          (d) => d.day_number === effectiveProgramDayNumber
        ) ??
        null
      );
    }
    if (!activeProgram || activeProgramDays.length === 0) return null;
    return (
      activeProgramDays.find(
        (d) => d.day_number === effectiveProgramDayNumber
      ) ?? null
    );
  }, [
    currentTrackLevelDays,
    currentDay,
    activeProgram,
    activeProgramDays,
    effectiveProgramDayNumber,
  ]);

  const todayDayType =
    activeProgramDay?.day_type ??
    (activeProgramDay?.is_rest_day || todayWorkoutPreviewIsRest()
      ? "rest"
      : "training");

  const isRestDayToday = todayDayType === "rest";
  const isRecoveryDayToday = todayDayType === "recovery";

  function todayWorkoutPreviewIsRest() {
    const exact = workouts.find(
      (w) =>
        w.track === activeTrack &&
        w.level === activeLevel &&
        w.day_number === currentDay
    );
    return exact?.workout_type === "rest";
  }

  const trackWorkouts = useMemo(() => {
    const exactLevel = workouts
      .filter((w) => w.track === activeTrack && w.level === activeLevel)
      .sort((a, b) => a.day_number - b.day_number);
    if (exactLevel.length > 0) return exactLevel;
    return workouts
      .filter((w) => w.track === activeTrack)
      .sort((a, b) => a.day_number - b.day_number);
  }, [workouts, activeTrack, activeLevel]);

  const todayWorkout = useMemo(() => {
    if (activeProgramDay && !activeProgramDay.is_rest_day && activeProgramDay.workout_id) {
      const enrolledWorkout = workouts.find(
        (w) => w.id === activeProgramDay.workout_id
      );
      if (enrolledWorkout) return enrolledWorkout;
    }
    return findTodayWorkout(trackWorkouts, currentDay);
  }, [activeProgramDay, currentDay, trackWorkouts, workouts]);

  const handleLevelRowEnter = async (
    targetLevel: FitnessLevel,
    targetDuration: TrainingDuration,
    targetWorkout: Workout | null
  ) => {
    if (switchingLevel) return;
    setSwitchingLevel(targetLevel);
    setTrackError(null);

    try {
      if (targetLevel !== activeLevel) {
        setActiveLevel(targetLevel);
        const supabase = createClient();
        const { data: matchedProgram } = await supabase
          .from("programs")
          .select("id")
          .eq("track", activeTrack)
          .eq("level", targetLevel)
          .eq("is_published", true)
          .limit(1)
          .maybeSingle();

        const updateFields: Record<string, unknown> = {
          level: targetLevel,
          selected_duration_minutes: targetDuration,
          daily_minutes: targetDuration,
        };
        if (matchedProgram?.id) {
          updateFields.active_program_id = matchedProgram.id;
        }
        await supabase.from("profiles").update(updateFields).eq("id", profile.id);
      }

      if (targetWorkout && canAccessWorkoutDay(accessState, targetWorkout.day_number)) {
        router.push(`/workout/${targetWorkout.id}?duration=${targetDuration}`);
      } else if (!canAccessWorkoutDay(accessState, currentDay)) {
        router.push("/pricing");
      } else if (targetWorkout) {
        router.push(`/workout/${targetWorkout.id}?duration=${targetDuration}`);
      }
    } catch {
      setTrackError("تعذّر فتح المستوى المختار. حاول مرة أخرى.");
    } finally {
      setSwitchingLevel(null);
    }
  };

  const workoutByDay = useMemo(() => {
    const map = new Map<number, Workout>();
    for (const w of trackWorkouts) {
      if (!map.has(w.day_number)) {
        map.set(w.day_number, w);
      }
    }
    return map;
  }, [trackWorkouts]);

  const handleTrackSwitch = async (nextTrack: Track) => {
    if (nextTrack === activeTrack || switchingTrack) return;

    const previousTrack = activeTrack;
    setActiveTrack(nextTrack);
    setTrackError(null);
    setSwitchingTrack(true);

    try {
      const supabase = createClient();
      const { data: matchedProgram } = await supabase
        .from("programs")
        .select("id")
        .eq("track", nextTrack)
        .eq("level", activeLevel)
        .eq("is_published", true)
        .limit(1)
        .maybeSingle();

      const updateFields: Record<string, unknown> = { track: nextTrack };
      if (matchedProgram?.id) {
        updateFields.active_program_id = matchedProgram.id;
      }

      const { error } = await supabase
        .from("profiles")
        .update(updateFields)
        .eq("id", profile.id);

      if (error) {
        setActiveTrack(previousTrack);
        setTrackError("تعذّر تحديث المسار الآن. حاول مرة أخرى.");
      } else {
        router.refresh();
      }
    } catch {
      setActiveTrack(previousTrack);
      setTrackError("تعذّر الاتصال بالخادم لتحديث المسار.");
    } finally {
      setSwitchingTrack(false);
    }
  };

  const getUnifiedPlanCover = (
    targetTrack: Track,
    targetLevel: FitnessLevel
  ): string => {
    const coverKey = getWorkoutCoverKey(targetTrack, targetLevel);
    const matchingProgramThumb =
      programThumbnails?.[coverKey] ??
      (activeProgram &&
      activeProgram.track === targetTrack &&
      activeProgram.level === targetLevel
        ? activeProgram.thumbnail_url
        : null);
    return resolveWorkoutCoverUrl(
      targetTrack,
      targetLevel,
      workoutCovers,
      matchingProgramThumb
    );
  };

  const todayUnlocked = todayWorkout
    ? canAccessWorkoutDay(accessState, todayWorkout.day_number)
    : false;
  const completedCount = Math.min(30, Math.max(0, currentDay - 1));
  const progressPercent = Math.round((completedCount / 30) * 100);
  const heroCoverKey = getWorkoutCoverKey(activeTrack, activeLevel);
  const heroCoverUrl = getUnifiedPlanCover(activeTrack, activeLevel);
  const heroExerciseCount = activeProgramDay
    ? (dayExerciseCountByProgramDayId[activeProgramDay.id] ?? 0)
    : 0;

  const trackLevelRows = useMemo(() => {
    return WORKOUT_COVER_SPECS.filter((spec) => spec.track === activeTrack).map(
      (spec) => {
        const levelWorkouts = workouts
          .filter((w) => w.track === activeTrack && w.level === spec.level)
          .sort((a, b) => a.day_number - b.day_number);
        const targetWorkout = findTodayWorkout(levelWorkouts, currentDay);
        const levelDays = programDaysByTrackLevel[spec.key] ?? [];
        const targetProgramDay =
          levelDays.find((d) => d.day_number === currentDay) ?? null;
        const exerciseCount = targetProgramDay
          ? (dayExerciseCountByProgramDayId[targetProgramDay.id] ?? 0)
          : 0;
        const coverUrl = resolveWorkoutCoverUrl(
          activeTrack,
          spec.level,
          workoutCovers,
          programThumbnails?.[spec.key] ??
            (activeProgram &&
            activeProgram.track === activeTrack &&
            activeProgram.level === spec.level
              ? activeProgram.thumbnail_url
              : null)
        );
        return {
          spec,
          targetWorkout,
          exerciseCount,
          coverUrl,
        };
      }
    );
  }, [
    activeTrack,
    workouts,
    currentDay,
    programDaysByTrackLevel,
    dayExerciseCountByProgramDayId,
    workoutCovers,
    programThumbnails,
    activeProgram,
  ]);

  return (
    <main className="mx-auto w-full max-w-lg overflow-x-hidden space-y-5 px-3 py-4 sm:px-6 sm:py-7">
      {/* App Brand Header */}
      <header className="flex w-full max-w-full min-w-0 items-center justify-between gap-1.5 overflow-hidden">
        <div className="min-w-0 shrink">
          <BrandLogo href="/dashboard" compact />
        </div>
        <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
          {showAdminPortalButton && (
            <Link
              href="/admin/login"
              className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap rounded-xl border border-[#C8FF00]/50 bg-[#C8FF00]/15 px-2 py-1.5 text-[11px] font-bold text-[#C8FF00] transition-colors hover:bg-[#C8FF00] hover:text-[#0E1117] sm:gap-1.5 sm:px-3 sm:text-xs"
            >
              <Shield className="h-3.5 w-3.5 shrink-0" />
              <span>لوحة الإدارة</span>
            </Link>
          )}
          <NotificationBell userId={profile.id} />
          {accessState.hasActivePro ? (
            <Link
              href="/pricing"
              aria-label="حالة اشتراك PRO"
              className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap rounded-xl bg-[#C8FF00] px-2.5 py-1.5 text-[11px] font-extrabold text-[#0E1117] transition-transform active:scale-95 sm:px-3 sm:text-xs"
            >
              <Crown className="h-3.5 w-3.5 shrink-0" />
              <span>PRO</span>
            </Link>
          ) : (
            <Link
              href="/pricing"
              className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap rounded-xl border border-[#C8FF00]/40 bg-[#1A1F29] px-2 py-1.5 text-[11px] font-semibold text-[#C8FF00] transition-colors hover:bg-[#C8FF00] hover:text-[#0E1117] sm:px-3 sm:text-xs"
            >
              <Crown className="h-3.5 w-3.5 shrink-0" />
              <span>ترقية إلى PRO</span>
            </Link>
          )}
        </div>
      </header>

      {/* Subscription / Trial Status Card */}
      {accessState.hasActivePro ? (
        <section className="flex items-center justify-between gap-3 rounded-2xl border border-[#C8FF00]/35 bg-[#C8FF00]/10 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C8FF00] text-[#0E1117]">
              <Crown className="h-4 w-4" />
            </span>
            <div className="space-y-0.5">
              <p className="font-heading text-xs font-extrabold text-white sm:text-sm">
                اشتراك Pro نشط
                {accessState.proDaysRemaining !== null
                  ? ` • متبقي ${formatArabicDaysRemaining(accessState.proDaysRemaining)}`
                  : ""}
              </p>
              <p className="text-[11px] text-[#9CA3AF]">
                {proPlanMeta ? `${proPlanMeta.nameAr} • ` : ""}
                {accessState.proExpiresAt
                  ? `ينتهي في ${new Intl.DateTimeFormat("ar-SA", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    }).format(new Date(accessState.proExpiresAt))}`
                  : "جميع البرامج والتمارين والغرف مفتوحة"}
              </p>
            </div>
          </div>
          <Link
            href="/pricing"
            className="shrink-0 rounded-xl border border-[#C8FF00]/40 bg-[#0E1117] px-3 py-1.5 text-[11px] font-bold text-[#C8FF00] hover:bg-[#C8FF00] hover:text-[#0E1117]"
          >
            إدارة الاشتراك
          </Link>
        </section>
      ) : accessState.isTrialActive ? (
        <section className="space-y-2.5 rounded-2xl border border-[#C8FF00]/30 bg-[#1A1F29] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#C8FF00]" />
              <span className="font-heading text-xs font-extrabold text-white sm:text-sm">
                التجربة المجانية نشطة • متبقي{" "}
                {formatArabicHoursRemaining(accessState.trialHoursRemaining)}
              </span>
            </div>
            <Link
              href="/pricing"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#C8FF00] px-3 py-1.5 text-[11px] font-bold text-[#0E1117]"
            >
              <Crown className="h-3 w-3" />
              <span>ترقية إلى Pro</span>
            </Link>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
            <span>متاح لك تمرين اليوم الأول الكامل مجاناً.</span>
            <span className="font-numeric inline-flex items-center gap-1 font-semibold text-white">
              <MessageSquare className="h-3 w-3 text-[#C8FF00]" />
              الرسائل المجانية المتبقية: {accessState.freeMessagesRemaining} /{" "}
              {FREE_MESSAGES_LIMIT}
            </span>
          </div>
        </section>
      ) : (
        <section className="space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div className="space-y-1">
              <p className="font-heading text-sm font-extrabold text-white">
                {accessState.status === "pro_expired"
                  ? "انتهى اشتراك HomeGym PRO"
                  : "انتهت مدة التجربة المجانية (24 ساعة)"}
              </p>
              <p className="text-xs leading-relaxed text-amber-100/90">
                {accessState.status === "pro_expired"
                  ? "جدّد اشتراكك الآن لاستعادة الوصول الكامل لجميع خطط التمرين والدردشة."
                  : "انتهى يوم التجربة المجاني. اشترك في إحدى باقات Pro لفتح خطة الـ 30 يوماً كاملة والمجتمع."}
              </p>
            </div>
          </div>
          <Link
            href="/pricing"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
          >
            <Crown className="h-4 w-4" />
            <span>اشترك في Pro الآن</span>
          </Link>
        </section>
      )}

      {announcementBanner?.enabled && announcementBanner.text && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 px-4 py-2.5 text-xs text-[#C8FF00]">
          <span>{announcementBanner.text}</span>
          {announcementBanner.cta_href && announcementBanner.cta_label && (
            <Link
              href={announcementBanner.cta_href}
              className="shrink-0 rounded-lg bg-[#C8FF00] px-2.5 py-1 font-bold text-[#0E1117]"
            >
              {announcementBanner.cta_label}
            </Link>
          )}
        </div>
      )}

      {/* Top Motivation Bar */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#9CA3AF]">
              {welcomeMessage || "أهلاً بعودتك، جاهز للتحدي؟"}
            </p>
            <h1 className="font-heading text-2xl font-extrabold text-white">
              {displayName}
            </h1>
          </div>

          {/* Daily Streak Badge (#FF6B00 flame accent) */}
          <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0E1117] px-3.5 py-2">
            <Flame className="h-5 w-5 text-[#FF6B00]" />
            <div className="text-right leading-tight">
              <p className="font-numeric text-lg font-extrabold text-white">
                {profile.current_streak}
              </p>
              <p className="text-[10px] text-[#9CA3AF]">أيام متتالية</p>
            </div>
          </div>
        </div>

        {/* Rank & XP Progress Bar */}
        <div className="mt-4 space-y-2 rounded-2xl bg-[#0E1117] p-3.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#C8FF00]/15 px-2.5 py-1 font-bold text-[#C8FF00]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>الرتبة: {rankInfo.title}</span>
              </span>
            </div>

            <div className="font-numeric flex items-center gap-1 font-bold text-white">
              <Zap className="h-3.5 w-3.5 text-[#C8FF00]" />
              <span>{profile.xp} XP</span>
            </div>
          </div>

          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[#1A1F29]"
            role="progressbar"
            aria-valuenow={rankInfo.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-[#C8FF00] transition-all duration-300"
              style={{ width: `${rankInfo.progressPercent}%` }}
            />
          </div>

          <p className="text-[11px] text-[#9CA3AF]">
            {rankInfo.nextRankTitle ? (
              <>
                متبقي{" "}
                <span className="font-numeric font-bold text-white">
                  {rankInfo.xpToNext} XP
                </span>{" "}
                للوصول إلى رتبة{" "}
                <span className="font-semibold text-[#C8FF00]">
                  {rankInfo.nextRankTitle}
                </span>
              </>
            ) : (
              <span className="font-semibold text-[#C8FF00]">
                وصلت إلى أعلى رتبة في HomeGym!
              </span>
            )}
          </p>
        </div>
      </section>

      {/* Track Switcher Pill (التخسيس vs الجسم بالكامل فقط) */}
      <section className="space-y-2">
        <div
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-[#161B22] p-1.5"
          role="group"
          aria-label="اختيار الهدف التدريبي"
        >
          {(["fat_loss", "muscle"] as const).map((trackOption) => {
            const isActive = activeTrack === trackOption;
            return (
              <button
                key={trackOption}
                type="button"
                disabled={switchingTrack}
                onClick={() => handleTrackSwitch(trackOption)}
                className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl text-sm font-bold transition-all disabled:opacity-70 ${
                  isActive
                    ? "bg-[#C8FF00] text-[#0E1117]"
                    : "text-[#9CA3AF] hover:text-white"
                }`}
              >
                {switchingTrack && isActive && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                <span>{TRACK_SHORT_LABELS[trackOption]}</span>
              </button>
            );
          })}
        </div>
        {trackError && (
          <p className="text-center text-xs text-red-400">{trackError}</p>
        )}
      </section>

      {/* Today's Workout Hero Card — تمرين اليوم */}
      <section className="overflow-hidden rounded-3xl border border-[#C8FF00]/25 bg-[#161B22] shadow-[0_12px_36px_rgba(0,0,0,0.35)]">
        {/* Hero Cover Banner */}
        <div className="relative h-48 w-full overflow-hidden bg-[#0E1117]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={`${heroCoverKey}-${heroCoverUrl}`}
            src={heroCoverUrl}
            alt={todayWorkout?.title || TRACK_SHORT_LABELS[activeTrack]}
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.dataset.fallbackApplied) {
                img.dataset.fallbackApplied = "1";
                img.src = DEFAULT_WORKOUT_COVERS[heroCoverKey];
              }
            }}
            className="h-full w-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#161B22] via-[#0E1117]/60 to-transparent" />

          <div className="absolute top-3.5 right-3.5 left-3.5 flex items-center justify-between gap-2">
            <span className="font-numeric inline-flex items-center gap-1.5 rounded-full bg-[#0E1117]/85 px-3 py-1 text-xs font-extrabold text-[#C8FF00] backdrop-blur-sm">
              <Dumbbell className="h-3.5 w-3.5" />
              <span>تمرين اليوم • اليوم {currentDay}</span>
            </span>

            {todayWorkout && (
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold backdrop-blur-sm ${
                  todayUnlocked
                    ? "bg-[#C8FF00] text-[#0E1117]"
                    : "bg-[#0E1117]/85 text-[#9CA3AF]"
                }`}
              >
                {accessState.hasActivePro
                  ? "PRO"
                  : todayUnlocked
                    ? "اليوم الأول مجاني"
                    : "PRO"}
              </span>
            )}
          </div>

          <div className="absolute right-4 bottom-3 left-4 flex items-end justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-[#C8FF00]">
                {TRACK_SHORT_LABELS[activeTrack]} • {LEVEL_LABELS[activeLevel] ?? activeLevel}
                {activeProgramDay?.phase_name
                  ? ` • ${activeProgramDay.phase_name}`
                  : ""}
              </p>
              <h2 className="font-heading text-xl leading-snug font-extrabold text-white">
                {activeProgramDay?.title_ar ||
                  todayWorkout?.title ||
                  `خطة ${TRACK_SHORT_LABELS[activeTrack]} — اليوم ${currentDay}`}
              </h2>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-5">
          {/* 30-Day Progress Bar inside Hero Card */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9CA3AF]">تقدم الخطة</span>
              <span className="font-numeric font-extrabold text-[#C8FF00]">
                {completedCount}/30
              </span>
            </div>
            <div
              className="h-2.5 w-full overflow-hidden rounded-full bg-[#0E1117]"
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-[#C8FF00] transition-all duration-300"
                style={{ width: `${Math.max(4, progressPercent)}%` }}
              />
            </div>
          </div>

          {isRestDayToday ? (
            <div className="space-y-4">
              <div className="space-y-2 rounded-2xl border border-sky-400/30 bg-sky-400/10 p-4">
                <p className="font-heading text-lg font-extrabold text-white">
                  {activeProgramDay?.title_ar || "اليوم يوم راحة وتعافٍ"}
                </p>
                <p className="text-xs leading-relaxed text-sky-100">
                  {activeProgramDay?.goal_ar ||
                    activeProgramDay?.notes ||
                    "جسمك يبني القوة أثناء الاستشفاء. حافظ على شرب الماء، النوم الجيد، أو مشي خفيف 10 دقائق."}
                </p>
              </div>
              {todayWorkout && todayUnlocked ? (
                <Link
                  href={`/workout/${todayWorkout.id}?duration=${selectedDuration}`}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3 text-sm font-extrabold text-[#0E1117]"
                >
                  <span>عرض يوم الراحة وإكماله</span>
                  <ArrowLeft className="h-4 w-4" />
                </Link>
              ) : (
                <Link
                  href="/pricing"
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3 text-sm font-extrabold text-[#0E1117]"
                >
                  <Crown className="h-4 w-4" />
                  <span>افتح خطة الـ 30 يوماً مع PRO</span>
                </Link>
              )}
            </div>
          ) : todayWorkout ? (
            <div className="space-y-4">
              {isRecoveryDayToday && (
                <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-3.5 py-2.5 text-xs text-emerald-100">
                  {activeProgramDay?.goal_ar ||
                    "جلسة تعافٍ ونشاط خفيف لاستعادة النشاط وتقليل الإجهاد."}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
                <span className="font-numeric inline-flex items-center gap-1 rounded-xl bg-[#0E1117] px-3 py-1.5 text-white">
                  <Clock className="h-3.5 w-3.5 text-[#C8FF00]" />
                  {activeProgramDay?.estimated_minutes &&
                  activeProgramDay.estimated_minutes > 0
                    ? activeProgramDay.estimated_minutes
                    : selectedDuration}{" "}
                  دقيقة
                </span>
                {heroExerciseCount > 0 && (
                  <span className="font-numeric inline-flex items-center gap-1 rounded-xl bg-[#0E1117] px-3 py-1.5 text-white">
                    <Dumbbell className="h-3.5 w-3.5 text-[#C8FF00]" />
                    {heroExerciseCount} تمريناً
                  </span>
                )}
                <span className="rounded-xl bg-[#0E1117] px-3 py-1.5 text-white">
                  {LEVEL_LABELS[activeLevel] ?? activeLevel}
                </span>
              </div>

              {Array.isArray(todayWorkout.safety_tags) &&
                todayWorkout.safety_tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(todayWorkout.safety_tags as SafetyTag[]).map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0E1117]/80 px-2.5 py-1 text-[11px] text-[#FFFFFF]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-[#C8FF00]" />
                        {SAFETY_TAG_LABELS[tag] ?? tag}
                      </span>
                    ))}
                  </div>
                )}

              {todayUnlocked ? (
                <Link
                  href={`/workout/${todayWorkout.id}?duration=${selectedDuration}`}
                  className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3.5 text-base font-extrabold text-[#0E1117] shadow-[0_8px_28px_rgba(200,255,0,0.25)] transition-transform active:scale-[0.98]"
                >
                  <span>بدء اليوم {currentDay}</span>
                  <ArrowLeft className="h-5 w-5" />
                </Link>
              ) : (
                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0E1117] p-4">
                  <div className="flex items-center gap-2.5 text-sm text-white">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#161B22] text-[#C8FF00]">
                      <Lock className="h-4 w-4" />
                    </span>
                    <p className="text-xs leading-relaxed text-[#9CA3AF]">
                      {accessState.isLocked
                        ? "انتهت مدة التجربة المجانية (24 ساعة). اشترك في HomeGym PRO لفتح جميع التمارين ومواصلة خطتك."
                        : "تمرين اليوم 2 فأكثر متاح لمشتركي HomeGym PRO فقط. افتح خطة الـ 30 يوماً بالكامل الآن."}
                    </p>
                  </div>
                  <Link
                    href="/pricing"
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3 text-sm font-bold text-[#0E1117] transition-transform active:scale-[0.98]"
                  >
                    <Crown className="h-4 w-4" />
                    <span>افتح خطة الـ 30 يوماً مع PRO</span>
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E1117] p-5 text-center text-sm text-[#9CA3AF]">
              لا توجد تمارين مضافة في هذا المسار حالياً.
            </div>
          )}
        </div>
      </section>

      {/* 3 Level Rows for Active Goal (مبتدئ 20د ⚡ / متوسط 40د ⚡⚡ / متقدم 60د ⚡⚡⚡) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-heading text-base font-extrabold text-white">
            أقسام هدف {TRACK_SHORT_LABELS[activeTrack]}
          </h2>
          <span className="text-[11px] text-[#9CA3AF]">
            المدة مرتبطة بالمستوى تلقائياً
          </span>
        </div>

        <div className="space-y-2.5">
          {trackLevelRows.map(({ spec, targetWorkout, exerciseCount, coverUrl }) => {
            const isCurrentLevel = activeLevel === spec.level;
            const isBusy = switchingLevel === spec.level;

            return (
              <button
                key={spec.key}
                type="button"
                disabled={switchingLevel !== null}
                onClick={() =>
                  void handleLevelRowEnter(
                    spec.level,
                    spec.durationMinutes,
                    targetWorkout
                  )
                }
                className={`group flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3 text-right transition-all hover:border-[#C8FF00]/50 active:scale-[0.99] disabled:opacity-70 ${
                  isCurrentLevel
                    ? "border-[#C8FF00]/50 bg-[#161B22]"
                    : "border-white/10 bg-[#161B22]/85"
                }`}
              >
                {/* Right side in RTL: Rounded Square Image + Details */}
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0E1117]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      key={`${spec.key}-${coverUrl}`}
                      src={coverUrl}
                      alt={spec.titleAr}
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!img.dataset.fallbackApplied) {
                          img.dataset.fallbackApplied = "1";
                          img.src = spec.defaultImageUrl;
                        }
                      }}
                      className="h-full w-full object-cover object-top"
                    />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-heading text-sm font-extrabold text-white">
                        {spec.shortLevelAr}
                      </span>
                      {isCurrentLevel && (
                        <span className="rounded-lg bg-[#C8FF00]/15 px-2 py-0.5 text-[10px] font-bold text-[#C8FF00]">
                          مستواك الحالي
                        </span>
                      )}
                    </div>

                    <div className="font-numeric flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
                      <span>{spec.durationMinutes} دقيقة</span>
                      {exerciseCount > 0 && (
                        <>
                          <span>•</span>
                          <span>{exerciseCount} تمريناً</span>
                        </>
                      )}
                    </div>

                    {/* Lightning Icons (1 / 2 / 3) */}
                    <div
                      className="flex items-center gap-0.5 pt-0.5"
                      aria-label={`مستوى الشدة ${spec.lightningCount} من 3`}
                    >
                      {Array.from({ length: 3 }, (_, i) => {
                        const lit = i < spec.lightningCount;
                        return (
                          <Zap
                            key={i}
                            className={`h-3.5 w-3.5 ${
                              lit
                                ? "fill-[#C8FF00] text-[#C8FF00]"
                                : "text-white/20"
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Left side in RTL: Entry Arrow */}
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0E1117] text-[#9CA3AF] transition-colors group-hover:bg-[#C8FF00] group-hover:text-[#0E1117]">
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowLeft className="h-4 w-4" />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 30-Day Progress Map */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-base font-bold text-white">
              خريطة تحدي الـ 30 يوماً
            </h2>
            <p className="text-xs text-[#9CA3AF]">
              مسار {TRACK_SHORT_LABELS[activeTrack]}
            </p>
          </div>
          <span className="font-numeric rounded-xl bg-[#0E1117] px-3 py-1 text-xs font-bold text-[#C8FF00]">
            {completedCount} / 30
          </span>
        </div>

        <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
          {Array.from({ length: 30 }, (_, index) => {
            const day = index + 1;
            const dayProgramRow = currentTrackLevelDays.find(
              (d) => d.day_number === day
            );
            const dayWorkout =
              (dayProgramRow?.workout_id
                ? workouts.find((w) => w.id === dayProgramRow.workout_id)
                : undefined) ?? workoutByDay.get(day);
            const dayType =
              dayProgramRow?.day_type ??
              (dayProgramRow?.is_rest_day || dayWorkout?.workout_type === "rest"
                ? "rest"
                : "training");
            const isCompleted = day < currentDay;
            const isActive = day === currentDay;
            const isUnlocked = canAccessWorkoutDay(accessState, day);
            const targetWorkoutId =
              dayWorkout?.id ?? dayProgramRow?.workout_id ?? null;

            const baseClasses =
              "relative flex min-h-[52px] flex-col items-center justify-center rounded-2xl border px-1 text-xs transition-all";

            const stateClasses = isActive
              ? "border-[#C8FF00] bg-[#C8FF00] text-[#0E1117] font-extrabold shadow-[0_4px_16px_rgba(200,255,0,0.25)]"
              : isCompleted
                ? "border-[#C8FF00]/35 bg-[#C8FF00]/10 text-white font-bold"
                : isUnlocked
                  ? dayType === "rest"
                    ? "border-sky-400/25 bg-sky-400/5 text-sky-200 hover:border-sky-400/50"
                    : dayType === "recovery"
                      ? "border-emerald-400/25 bg-emerald-400/5 text-emerald-200 hover:border-emerald-400/50"
                      : dayType === "assessment"
                        ? "border-amber-400/35 bg-amber-400/10 text-amber-200 hover:border-amber-400/60"
                        : "border-white/15 bg-[#0E1117] text-white hover:border-[#C8FF00]/50"
                  : "border-white/5 bg-[#0E1117]/70 text-[#9CA3AF]";

            const dayTypeLabel =
              dayType === "rest"
                ? "راحة"
                : dayType === "recovery"
                  ? "تعافٍ"
                  : dayType === "assessment"
                    ? "تقييم"
                    : null;

            const content = (
              <>
                <span className="font-numeric text-sm font-bold">{day}</span>
                {isCompleted ? (
                  <Check
                    className={`mt-0.5 h-3 w-3 stroke-[3] ${
                      isActive ? "text-[#0E1117]" : "text-[#C8FF00]"
                    }`}
                  />
                ) : !isUnlocked ? (
                  <Lock className="mt-0.5 h-2.5 w-2.5 text-[#9CA3AF]" />
                ) : isActive ? (
                  <span className="mt-0.5 text-[9px] font-bold">اليوم</span>
                ) : dayTypeLabel ? (
                  <span className="mt-0.5 text-[9px] font-semibold opacity-85">
                    {dayTypeLabel}
                  </span>
                ) : null}
              </>
            );

            if (targetWorkoutId && isUnlocked) {
              return (
                <Link
                  key={day}
                  href={`/workout/${targetWorkoutId}?duration=${selectedDuration}`}
                  className={`${baseClasses} ${stateClasses}`}
                  title={dayProgramRow?.title_ar || dayWorkout?.title || `اليوم ${day}`}
                >
                  {content}
                </Link>
              );
            }

            if (!isUnlocked) {
              return (
                <Link
                  key={day}
                  href="/pricing"
                  className={`${baseClasses} ${stateClasses}`}
                  title="متاح مع باقة PRO"
                >
                  {content}
                </Link>
              );
            }

            return (
              <div key={day} className={`${baseClasses} ${stateClasses}`}>
                {content}
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Program Progress & Quick Tools Strip */}
      {activeProgram && activeEnrollment && (
        <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#9CA3AF]">برنامجك الحالي</span>
            <Link
              href="/programs"
              className="font-semibold text-[#C8FF00] hover:underline"
            >
              تبديل / استعراض البرامج
            </Link>
          </div>
          <p className="font-heading text-sm font-bold text-white">
            {activeProgram.title}
          </p>
          <p className="font-numeric text-[11px] text-[#9CA3AF]">
            التقدم: اليوم {activeEnrollment.current_day} من{" "}
            {activeProgram.duration_days}
          </p>
        </section>
      )}

      {/* Prominent Programs & Calendar Section (No Exercises / No Duplicate Challenges/Badges) */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link
          href="/programs"
          prefetch={true}
          className="group flex items-center justify-between gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-5 transition-all duration-150 hover:border-[#C8FF00]/50 hover:bg-[#1A1F29]/90 active:scale-[0.99]"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#C8FF00]/15 text-[#C8FF00]">
              <CalendarRange className="h-6 w-6" />
            </span>
            <div className="space-y-0.5">
              <h3 className="font-heading text-base font-extrabold text-white">
                البرامج التدريبية
              </h3>
              <p className="text-xs leading-relaxed text-[#9CA3AF]">
                تصفح الخطط الـ 6 (30 يوماً) واختر مستواك
              </p>
            </div>
          </div>
          <ArrowLeft className="h-4 w-4 shrink-0 text-[#9CA3AF] transition-transform duration-150 group-hover:-translate-x-1 group-hover:text-[#C8FF00]" />
        </Link>

        <Link
          href="/calendar"
          prefetch={true}
          className="group flex items-center justify-between gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-5 transition-all duration-150 hover:border-[#C8FF00]/50 hover:bg-[#1A1F29]/90 active:scale-[0.99]"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#C8FF00]/15 text-[#C8FF00]">
              <Calendar className="h-6 w-6" />
            </span>
            <div className="space-y-0.5">
              <h3 className="font-heading text-base font-extrabold text-white">
                التقويم التدريبي
              </h3>
              <p className="text-xs leading-relaxed text-[#9CA3AF]">
                تابع سجل جلساتك اليومية وانتظامك الشهري
              </p>
            </div>
          </div>
          <ArrowLeft className="h-4 w-4 shrink-0 text-[#9CA3AF] transition-transform duration-150 group-hover:-translate-x-1 group-hover:text-[#C8FF00]" />
        </Link>
      </section>

      <PwaInstallBanner />
    </main>
  );
}
