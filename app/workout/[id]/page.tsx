import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Sparkles } from "lucide-react";
import { SubscriptionPaywall } from "@/components/SubscriptionPaywall";
import { WorkoutSessionClient } from "@/components/WorkoutSessionClient";
import { getPublishedCmsSettings } from "@/lib/cms";
import { canAccessWorkoutDay, getSubscriptionAccessState } from "@/lib/subscriptions";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  buildPlanFromProgramDayExercises,
  buildResolvedSessionPlan,
  extractActiveRestrictions,
  type ResolvedSessionPlan,
} from "@/lib/training/alternatives";
import { batchSignTrainingVideos, cleanVideoUrl } from "@/lib/training/storage";
import {
  getDurationForLevel,
  normalizeTrainingDuration,
} from "@/lib/training/constants";
import {
  DEFAULT_WORKOUT_COVERS,
  getWorkoutCoverKey,
  mergeWorkoutCoverOverrides,
  resolveWorkoutCoverUrl,
  WORKOUT_COVER_APP_SETTING_KEY,
} from "@/lib/training/workoutCovers";
import type {
  CooldownRoutineExercise,
  Exercise,
  ExerciseAlternativeRow,
  Profile,
  Program,
  ProgramDay,
  ProgramDayExercise,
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
}

export default async function WorkoutPage({
  params,
}: WorkoutPageProps) {
  if (!getSupabaseEnv()) {
    redirect("/auth");
  }

  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/auth");
  }

  const [{ data: workoutById }, { data: programDayById }, { data: profileData }] =
    await Promise.all([
      supabase.from("workouts").select("*").eq("id", id).maybeSingle(),
      supabase.from("program_days").select("*").eq("id", id).maybeSingle(),
      supabase
        .from("profiles")
        .select(
          "id, display_name, is_pro, pro_expires_at, pro_plan, trial_started_at, created_at, free_messages_used, safety_tags, selected_duration_minutes, active_program_id, track, level"
        )
        .eq("id", user.id)
        .maybeSingle(),
    ]);

  let workout = (workoutById as Workout | null) ?? null;
  const resolvedProgramDayById = (programDayById as ProgramDay | null) ?? null;

  if (!workout && resolvedProgramDayById?.workout_id) {
    const { data: linkedWorkout } = await supabase
      .from("workouts")
      .select("*")
      .eq("id", resolvedProgramDayById.workout_id)
      .maybeSingle();
    workout = (linkedWorkout as Workout | null) ?? null;
  }

  let programFromDay: Program | null = null;
  if (!workout && resolvedProgramDayById) {
    const { data: progForDay } = await supabase
      .from("programs")
      .select("*")
      .eq("id", resolvedProgramDayById.program_id)
      .maybeSingle();
    programFromDay = (progForDay as Program | null) ?? null;
    if (programFromDay) {
      workout = {
        id: resolvedProgramDayById.workout_id ?? resolvedProgramDayById.id,
        track: programFromDay.track,
        level: programFromDay.level,
        day_number: resolvedProgramDayById.day_number,
        title:
          resolvedProgramDayById.title_ar ||
          resolvedProgramDayById.title_override ||
          `اليوم ${resolvedProgramDayById.day_number}`,
        duration_minutes: Math.max(
          1,
          resolvedProgramDayById.estimated_minutes ||
            programFromDay.session_minutes ||
            getDurationForLevel(programFromDay.level)
        ),
        workout_type:
          resolvedProgramDayById.day_type === "rest" ||
          resolvedProgramDayById.is_rest_day
            ? "rest"
            : "training",
        week_phase: resolvedProgramDayById.phase_name ?? undefined,
        is_free: resolvedProgramDayById.day_number === 1,
        safety_tags: [],
        thumbnail_url: programFromDay.thumbnail_url ?? null,
        created_at: new Date().toISOString(),
      };
    }
  }

  if (!workout) {
    notFound();
  }

  const profile = profileData as Pick<
    Profile,
    | "id"
    | "display_name"
    | "is_pro"
    | "pro_expires_at"
    | "pro_plan"
    | "trial_started_at"
    | "created_at"
    | "free_messages_used"
    | "safety_tags"
    | "selected_duration_minutes"
    | "active_program_id"
    | "track"
    | "level"
  > | null;

  const effectiveDayNumber =
    resolvedProgramDayById?.day_number ?? workout.day_number;
  const accessState = getSubscriptionAccessState(profile);
  const canAccess = canAccessWorkoutDay(accessState, effectiveDayNumber);

  if (!canAccess) {
    const paywallTitle = accessState.isLocked
      ? accessState.status === "pro_expired"
        ? "انتهى اشتراك HomeGym PRO"
        : "انتهت فترة التجربة المجانية (24 ساعة)"
      : `اليوم ${effectiveDayNumber} متاح لمشتركي HomeGym PRO`;

    const paywallDescription = accessState.isLocked
      ? `انتهت فترة التجربة المجانية ليوم واحد. اختر إحدى باقات Pro لفتح «${workout.title}» وجميع تمارين الخطة كاملة.`
      : `خلال التجربة المجانية يتاح لك تمرين اليوم الأول الكامل فقط. اشترك في HomeGym PRO لفتح «${workout.title}» وبقية خطة الـ 30 يوماً كاملة.`;

    return (
      <main className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
        <SubscriptionPaywall
          userId={user.id}
          userEmail={user.email ?? null}
          userName={profile?.display_name ?? null}
          title={paywallTitle}
          description={paywallDescription}
        />
      </main>
    );
  }

  // Load training context cleanly in parallel
  const [
    cms,
    { data: liveCoverRow },
    { data: settingsData },
    { data: programDayByWorkoutData },
    { data: workoutExercisesData },
    { data: legacyExercisesData },
    { data: allExercisesData },
    { data: alternativesData },
    { data: programMatchData },
    { data: fallbackWarmupData },
    { data: fallbackCooldownData },
    { data: enrollmentData },
  ] = await Promise.all([
    getPublishedCmsSettings(),
    supabase
      .from("app_settings")
      .select("value")
      .eq("key", WORKOUT_COVER_APP_SETTING_KEY)
      .maybeSingle(),
    supabase.from("training_settings").select("*").limit(1).maybeSingle(),
    resolvedProgramDayById
      ? Promise.resolve({ data: resolvedProgramDayById })
      : supabase
          .from("program_days")
          .select("*")
          .eq("workout_id", workout.id)
          .limit(1)
          .maybeSingle(),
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
      .eq("is_active", true)
      .neq("status", "inactive")
      .neq("status", "archived")
      .is("archived_at", null),
    supabase
      .from("exercise_alternatives")
      .select("*")
      .eq("status", "active"),
    programFromDay
      ? Promise.resolve({ data: programFromDay })
      : supabase
          .from("programs")
          .select(
            "id, slug, goal, title, title_ar, goal_ar, description, thumbnail_url, track, level, session_minutes, default_warmup_id, default_cooldown_id"
          )
          .eq("track", workout.track)
          .eq("level", workout.level)
          .eq("is_published", true)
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
    | "slug"
    | "goal"
    | "title"
    | "title_ar"
    | "goal_ar"
    | "description"
    | "thumbnail_url"
    | "track"
    | "level"
    | "session_minutes"
    | "default_warmup_id"
    | "default_cooldown_id"
  > | null;

  let resolvedProgramDay = (programDayByWorkoutData as ProgramDay | null) ?? null;
  if (!resolvedProgramDay && matchedProgram?.id) {
    const { data: dayByProgAndNum } = await supabase
      .from("program_days")
      .select("*")
      .eq("program_id", matchedProgram.id)
      .eq("day_number", effectiveDayNumber)
      .maybeSingle();
    resolvedProgramDay = (dayByProgAndNum as ProgramDay | null) ?? null;
  }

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

  const [{ data: programDayExercisesData }, { data: warmupItemsData }, { data: cooldownItemsData }] =
    await Promise.all([
      resolvedProgramDay?.id
        ? supabase
            .from("program_day_exercises")
            .select("*")
            .eq("program_day_id", resolvedProgramDay.id)
            .order("order_index", { ascending: true })
        : Promise.resolve({ data: [] }),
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
  const exerciseBySlug = new Map<string, Exercise>();
  for (const ex of allExercises) {
    exerciseById.set(ex.id, ex);
    if (ex.slug) exerciseBySlug.set(ex.slug, ex);
  }
  const legacyExercises = (legacyExercisesData ?? []) as Exercise[];
  for (const lex of legacyExercises) {
    if (!exerciseById.has(lex.id)) {
      exerciseById.set(lex.id, lex);
    }
    if (lex.slug && !exerciseBySlug.has(lex.slug)) {
      exerciseBySlug.set(lex.slug, lex);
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
  const programDayExercises = (programDayExercisesData ?? []) as ProgramDayExercise[];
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

  // Duration is strictly linked to the program/level (20=beginner, 40=intermediate, 60=advanced)
  const initialDuration: TrainingDuration = normalizeTrainingDuration(
    matchedProgram?.session_minutes,
    workout.level
  );

  const dayType =
    resolvedProgramDay?.day_type ??
    (resolvedProgramDay?.is_rest_day || workout.workout_type === "rest"
      ? "rest"
      : "training");
  const isRestDay = dayType === "rest";
  const isActiveRecovery = dayType === "recovery";

  const durations: TrainingDuration[] = [20, 40, 60];
  const plansByDuration = Object.fromEntries(
    durations.map((dur): [TrainingDuration, ResolvedSessionPlan] => {
      if (programDayExercises.length > 0) {
        return [
          dur,
          buildPlanFromProgramDayExercises({
            durationMinutes: dur,
            isActiveRecovery,
            activeRestrictions,
            settings,
            dayExercises: programDayExercises,
            alternatives,
            exerciseById,
            exerciseBySlug,
            signedVideoMap,
          }),
        ];
      }

      if (isRestDay) {
        return [
          dur,
          {
            durationMinutes: dur,
            activeRestrictions,
            warmupSkipped: true,
            cooldownSkipped: true,
            isActiveRecovery: false,
            circuitRounds: 1,
            warmupSteps: [],
            warmupTotalSeconds: 0,
            mainExercises: [],
            excludedExercises: [],
            cooldownSteps: [],
            cooldownTotalSeconds: 0,
            mainEstimatedSeconds: 0,
            totalEstimatedSeconds: 0,
            needsAdminReview: false,
          },
        ];
      }

      return [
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
      ];
    })
  ) as Record<TrainingDuration, ResolvedSessionPlan>;

  const hasAnyContent =
    isRestDay ||
    durations.some(
      (d) =>
        plansByDuration[d].mainExercises.length > 0 ||
        plansByDuration[d].needsAdminReview ||
        plansByDuration[d].warmupSteps.length > 0
    );

  if (!hasAnyContent) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-[#0E1117] px-5 py-8 text-[#FFFFFF]">
        <div className="w-full max-w-md space-y-4 rounded-3xl border border-white/10 bg-[#161B22] p-6 text-center">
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

  const liveWorkoutCovers = liveCoverRow?.value
    ? mergeWorkoutCoverOverrides(liveCoverRow.value)
    : cms.workoutCovers;
  const fallbackCoverUrl =
    DEFAULT_WORKOUT_COVERS[getWorkoutCoverKey(workout.track, workout.level)];
  const coverImageUrl = resolveWorkoutCoverUrl(
    workout.track,
    workout.level,
    liveWorkoutCovers,
    matchedProgram?.thumbnail_url
  );

  const estimatedMinutes =
    resolvedProgramDay?.estimated_minutes ??
    (isRestDay ? 0 : initialDuration);

  return (
    <WorkoutSessionClient
      userId={user.id}
      workout={workout}
      initialDuration={initialDuration}
      plansByDuration={plansByDuration}
      planMeta={{
        title:
          matchedProgram?.title_ar ||
          matchedProgram?.title ||
          (workout.track === "fat_loss"
            ? "خطة التخسيس وحرق الدهون"
            : "خطة الجسم بالكامل وبناء العضلات"),
        dayTitle:
          resolvedProgramDay?.title_ar ||
          resolvedProgramDay?.title_override ||
          workout.title,
        goalAr:
          resolvedProgramDay?.goal_ar ||
          matchedProgram?.goal_ar ||
          matchedProgram?.description ||
          "برنامج منزلي متدرج بدون معدات",
        level: workout.level,
        dayNumber: effectiveDayNumber,
        weekPhase:
          resolvedProgramDay?.phase_name ?? workout.week_phase ?? null,
        dayType,
        estimatedMinutes,
        defaultRestSeconds: settings?.default_exercise_rest_seconds ?? 30,
        programDayId: resolvedProgramDay?.id ?? null,
        coverImageUrl,
        fallbackCoverUrl,
      }}
    />
  );
}
