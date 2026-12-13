import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight, Crown, Lock, Sparkles } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { WorkoutSessionClient } from "@/components/WorkoutSessionClient";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  buildResolvedSessionPlan,
  extractActiveRestrictions,
} from "@/lib/training/alternatives";
import { batchSignTrainingVideos } from "@/lib/training/storage";
import type {
  CooldownRoutineExercise,
  Exercise,
  ExerciseAlternativeRow,
  Profile,
  Program,
  TrainingDuration,
  TrainingSettings,
  WarmupRoutineExercise,
  Workout,
  WorkoutExerciseConfig,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "معاينة ومشغل التمرين",
  description: "استعرض تفاصيل جلسة اليوم بالكامل ثم ابدأ التمرين مع الإحماء والتهدئة.",
};

interface WorkoutPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ duration?: string }>;
}

function parseDurationParam(
  raw: string | undefined,
  fallback?: number | null
): TrainingDuration {
  if (raw === "15") return 15;
  if (raw === "30") return 30;
  if (raw === "45") return 45;
  if (fallback === 30) return 30;
  if (fallback === 45) return 45;
  return 15;
}

export default async function WorkoutPage({
  params,
  searchParams,
}: WorkoutPageProps) {
  if (!getSupabaseEnv()) {
    redirect("/auth");
  }

  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/auth");
  }

  const [{ data: workoutData }, { data: profileData }] = await Promise.all([
    supabase.from("workouts").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("profiles")
      .select(
        "id, is_pro, safety_tags, selected_duration_minutes, active_program_id, track, level"
      )
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  const workout = workoutData as Workout | null;
  if (!workout) {
    notFound();
  }

  const profile = profileData as Pick<
    Profile,
    | "id"
    | "is_pro"
    | "safety_tags"
    | "selected_duration_minutes"
    | "active_program_id"
    | "track"
    | "level"
  > | null;

  const canAccess = workout.is_free || Boolean(profile?.is_pro);

  if (!canAccess) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-[#0E1117] px-5 py-8 text-[#FFFFFF]">
        <div className="mb-8">
          <BrandLogo href="/dashboard" compact />
        </div>
        <div className="w-full max-w-md space-y-5 rounded-3xl border border-white/10 bg-[#1A1F29] p-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0E1117] text-[#C8FF00]">
            <Lock className="h-8 w-8" />
          </div>
          <div className="space-y-2">
            <h1 className="font-heading text-xl font-extrabold text-white">
              تمرين مخصص لمشتركي HomeGym PRO
            </h1>
            <p className="text-sm leading-relaxed text-[#9CA3AF]">
              «{workout.title}» متاح ضمن خطة PRO الكاملة للـ 30 يوماً. قم بالترقية
              لفتح جميع الأيام والتمارين.
            </p>
          </div>
          <div className="space-y-2.5">
            <Link
              href="/pricing"
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3 text-sm font-bold text-[#0E1117]"
            >
              <Crown className="h-4 w-4" />
              <span>افتح خطة الـ 30 يوماً مع PRO</span>
            </Link>
            <Link
              href="/dashboard"
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#0E1117] px-5 py-2.5 text-xs font-semibold text-white"
            >
              <ArrowRight className="h-4 w-4" />
              <span>العودة إلى لوحة اليوم</span>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (workout.workout_type === "rest") {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-[#0E1117] px-5 py-8 text-[#FFFFFF]">
        <div className="w-full max-w-md space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#C8FF00]/15 text-[#C8FF00]">
            <Sparkles className="h-7 w-7" />
          </div>
          <h1 className="font-heading text-xl font-extrabold text-white">
            اليوم يوم راحة وتعافٍ
          </h1>
          <p className="text-xs leading-relaxed text-[#9CA3AF]">
            الراحة جزء أساسي من بناء العضلات وخسارة الوزن بشكل صحي. خذ قسطاً من
            النوم والمشي الخفيف واستعد للجلسة القادمة!
          </p>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#C8FF00] px-5 text-sm font-bold text-[#0E1117]"
          >
            العودة للرئيسية
          </Link>
        </div>
      </main>
    );
  }

  // Load training context cleanly in parallel
  const [
    { data: settingsData },
    { data: workoutExercisesData },
    { data: legacyExercisesData },
    { data: allExercisesData },
    { data: alternativesData },
    { data: programMatchData },
    { data: fallbackWarmupData },
    { data: fallbackCooldownData },
    { data: enrollmentData },
  ] = await Promise.all([
    supabase.from("training_settings").select("*").limit(1).maybeSingle(),
    supabase
      .from("workout_exercises")
      .select("*")
      .eq("workout_id", workout.id)
      .order("order_index", { ascending: true }),
    supabase
      .from("exercises")
      .select("*")
      .eq("workout_id", workout.id)
      .neq("status", "archived")
      .is("archived_at", null)
      .order("order_index", { ascending: true }),
    supabase
      .from("exercises")
      .select("*")
      .neq("status", "inactive")
      .neq("status", "archived")
      .is("archived_at", null),
    supabase
      .from("exercise_alternatives")
      .select("*")
      .eq("status", "active"),
    supabase
      .from("programs")
      .select("id, title, goal_ar, description, track, level, default_warmup_id, default_cooldown_id")
      .eq("track", workout.track)
      .eq("level", workout.level)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("warmup_routines")
      .select("id")
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("cooldown_routines")
      .select("id")
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    profile?.active_program_id
      ? supabase
          .from("user_programs")
          .select("mobility_restrictions, selected_duration_minutes")
          .eq("user_id", user.id)
          .eq("program_id", profile.active_program_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const matchedProgram = programMatchData as Pick<
    Program,
    | "id"
    | "title"
    | "goal_ar"
    | "description"
    | "track"
    | "level"
    | "default_warmup_id"
    | "default_cooldown_id"
  > | null;

  const targetWarmupId =
    workout.warmup_routine_id ??
    matchedProgram?.default_warmup_id ??
    (fallbackWarmupData?.id as string | undefined) ??
    null;
  const targetCooldownId =
    workout.cooldown_routine_id ??
    matchedProgram?.default_cooldown_id ??
    (fallbackCooldownData?.id as string | undefined) ??
    null;

  const [{ data: warmupItemsData }, { data: cooldownItemsData }] =
    await Promise.all([
      targetWarmupId
        ? supabase
            .from("warmup_routine_exercises")
            .select("*")
            .eq("routine_id", targetWarmupId)
            .order("order_index", { ascending: true })
        : Promise.resolve({ data: [] }),
      targetCooldownId
        ? supabase
            .from("cooldown_routine_exercises")
            .select("*")
            .eq("routine_id", targetCooldownId)
            .order("order_index", { ascending: true })
        : Promise.resolve({ data: [] }),
    ]);

  const allExercises = (allExercisesData ?? []) as Exercise[];
  const exerciseById = new Map<string, Exercise>();
  for (const ex of allExercises) {
    exerciseById.set(ex.id, ex);
  }
  const legacyExercises = (legacyExercisesData ?? []) as Exercise[];
  for (const lex of legacyExercises) {
    if (!exerciseById.has(lex.id)) {
      exerciseById.set(lex.id, lex);
    }
  }

  // Batch-sign ONLY approved Supabase Storage training videos
  const approvedPaths: string[] = [];
  for (const ex of exerciseById.values()) {
    if (ex.video_status === "approved" && ex.video_storage_path) {
      approvedPaths.push(ex.video_storage_path);
    }
  }
  const signedVideoMap = await batchSignTrainingVideos(
    supabase,
    approvedPaths,
    7200
  );

  const settings = (settingsData ?? null) as TrainingSettings | null;
  const workoutConfigs = (workoutExercisesData ?? []) as WorkoutExerciseConfig[];
  const warmupItems = (warmupItemsData ?? []) as WarmupRoutineExercise[];
  const cooldownItems = (cooldownItemsData ?? []) as CooldownRoutineExercise[];
  const alternatives = (alternativesData ?? []) as ExerciseAlternativeRow[];

  const enrollment = enrollmentData as {
    mobility_restrictions?: string[];
    selected_duration_minutes?: number;
  } | null;

  const activeRestrictions = extractActiveRestrictions(
    profile?.safety_tags ?? [],
    enrollment?.mobility_restrictions ?? []
  );

  const initialDuration = parseDurationParam(
    sp.duration,
    enrollment?.selected_duration_minutes ?? profile?.selected_duration_minutes
  );

  const durations: TrainingDuration[] = [15, 30, 45];
  const plansByDuration = Object.fromEntries(
    durations.map((dur) => [
      dur,
      buildResolvedSessionPlan({
        durationMinutes: dur,
        activeRestrictions,
        settings,
        warmupItems,
        cooldownItems,
        workoutConfigs,
        legacyExercises,
        alternatives,
        exerciseById,
        skipWarmup: Boolean(workout.skip_warmup),
        skipCooldown: Boolean(workout.skip_cooldown),
        allowSkipOverride: Boolean(workout.allow_skip_override),
        signedVideoMap,
      }),
    ])
  ) as Record<TrainingDuration, ReturnType<typeof buildResolvedSessionPlan>>;

  const hasAnyContent = durations.some(
    (d) =>
      plansByDuration[d].mainExercises.length > 0 ||
      plansByDuration[d].needsAdminReview ||
      plansByDuration[d].warmupSteps.length > 0
  );

  if (!hasAnyContent) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-[#0E1117] px-5 py-8 text-[#FFFFFF]">
        <div className="w-full max-w-md space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-6 text-center">
          <h1 className="font-heading text-lg font-bold text-white">
            لا توجد تمارين مضافة لهذه الجلسة بعد
          </h1>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[46px] w-full items-center justify-center rounded-2xl bg-[#C8FF00] px-5 text-sm font-bold text-[#0E1117]"
          >
            العودة للرئيسية
          </Link>
        </div>
      </main>
    );
  }

  return (
    <WorkoutSessionClient
      userId={user.id}
      workout={workout}
      initialDuration={initialDuration}
      plansByDuration={plansByDuration}
      planMeta={{
        title:
          matchedProgram?.title ??
          (workout.track === "muscle" ? "خطة بناء العضلات" : "خطة خسارة الوزن"),
        goalAr:
          matchedProgram?.goal_ar ??
          matchedProgram?.description ??
          "برنامج منزلي متدرج بدون معدات",
        level: workout.level,
        dayNumber: workout.day_number,
        weekPhase: workout.week_phase ?? null,
      }}
    />
  );
}
