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
  buildResolvedSessionPlan,
  extractActiveRestrictions,
  type ResolvedSessionPlan,
} from "@/lib/training/alternatives";
import { batchSignTrainingVideos } from "@/lib/training/storage";
import { getDurationForLevel } from "@/lib/training/constants";
import {
  DEFAULT_WORKOUT_COVERS,
  getWorkoutCoverKey,
  mergeWorkoutCoverOverrides,
  resolveWorkoutCoverUrl,
  WORKOUT_COVER_APP_SETTING_KEY,
} from "@/lib/training/workoutCovers";
import {
  cleanVideoUrl,
  getV2EasierAlternative,
  getV2ExerciseBySlug,
  inferCategoryFromV2Slug,
  resolveV2LowImpactAlternative,
  sliceV2SessionDeterministic,
  toDbExerciseShape,
  V2_EXERCISES,
} from "@/lib/training/v2";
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

  const [{ data: workoutData }, { data: profileData }] = await Promise.all([
    supabase.from("workouts").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("profiles")
      .select(
        "id, display_name, is_pro, pro_expires_at, pro_plan, trial_started_at, created_at, free_messages_used, safety_tags, selected_duration_minutes, active_program_id, track, level"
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

  const accessState = getSubscriptionAccessState(profile);
  const canAccess = canAccessWorkoutDay(accessState, workout.day_number);

  if (!canAccess) {
    const paywallTitle = accessState.isLocked
      ? accessState.status === "pro_expired"
        ? "انتهى اشتراك HomeGym PRO"
        : "انتهت فترة التجربة المجانية (24 ساعة)"
      : `اليوم ${workout.day_number} متاح لمشتركي HomeGym PRO`;

    const paywallDescription = accessState.isLocked
      ? `انتهت فترة التجربة المجانية ليوم واحد. اختر إحدى باقات Pro لفتح «${workout.title}» وجميع تمارين الخطة كاملة عبر SpaceRemit.`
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
    cms,
    { data: liveCoverRow },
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
    getPublishedCmsSettings(),
    supabase
      .from("app_settings")
      .select("value")
      .eq("key", WORKOUT_COVER_APP_SETTING_KEY)
      .maybeSingle(),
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
      .select(
        "id, title, goal_ar, description, thumbnail_url, track, level, default_warmup_id, default_cooldown_id"
      )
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
    | "thumbnail_url"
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

  const resolveVideoForExercise = (ex: Exercise): string | null => {
    const publicVideo = cleanVideoUrl(ex.video_url) || cleanVideoUrl(ex.media_url);
    if (publicVideo) return publicVideo;
    if (ex.video_storage_path && ex.video_status === "approved") {
      const signed = signedVideoMap.get(ex.video_storage_path);
      if (signed) return signed;
    }
    return null;
  };

  const resolveBySlug = (slug: string): Exercise | null => {
    const sbRow = exerciseBySlug.get(slug) ?? null;
    const v2Ex = getV2ExerciseBySlug(slug);
    if (v2Ex) return toDbExerciseShape(v2Ex, sbRow);
    return sbRow;
  };

  const resolveSwapAlt = (
    slug: string,
    group: "warmup" | "cooldown" | "main",
    usedSlugs: Set<string>,
    seedIdx: number
  ): { altEx: Exercise | null; altVideoUrl: string | null } => {
    const currentV2 = getV2ExerciseBySlug(slug);
    const v2Alt = currentV2?.requires_jumping
      ? resolveV2LowImpactAlternative(slug)
      : getV2EasierAlternative(slug);
    if (v2Alt && v2Alt.id !== slug) {
      const altDb = toDbExerciseShape(v2Alt, exerciseBySlug.get(v2Alt.id) ?? null);
      return { altEx: altDb, altVideoUrl: resolveVideoForExercise(altDb) };
    }

    const candidates = V2_EXERCISES.filter((candidate) => {
      if (candidate.id === slug) return false;
      const cat = inferCategoryFromV2Slug(candidate.id, candidate.exercise_type);
      if (group === "warmup") return cat === "warmup";
      if (group === "cooldown") return cat === "cooldown";
      if (cat === "warmup" || cat === "cooldown") return false;
      const isFatLoss = candidate.exercise_type === "لياقة";
      const matchesTrack = workout.track === "fat_loss" ? isFatLoss : !isFatLoss;
      return matchesTrack && !usedSlugs.has(candidate.id);
    });

    const fallbackPool =
      candidates.length > 0
        ? candidates
        : V2_EXERCISES.filter((c) => {
            if (c.id === slug) return false;
            const cat = inferCategoryFromV2Slug(c.id, c.exercise_type);
            if (group === "warmup") return cat === "warmup";
            if (group === "cooldown") return cat === "cooldown";
            return cat !== "warmup" && cat !== "cooldown";
          });

    if (fallbackPool.length === 0) return { altEx: null, altVideoUrl: null };
    const picked = fallbackPool[seedIdx % fallbackPool.length];
    const altDb = toDbExerciseShape(picked, exerciseBySlug.get(picked.id) ?? null);
    return { altEx: altDb, altVideoUrl: resolveVideoForExercise(altDb) };
  };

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

  // Duration is strictly linked to the workout/plan level (20=beginner, 40=intermediate, 60=advanced)
  const initialDuration: TrainingDuration = getDurationForLevel(workout.level);
  const enforceNoJumping =
    activeRestrictions.includes("jumping") ||
    (profile?.safety_tags ?? []).includes("no_jumping");

  const durations: TrainingDuration[] = [20, 40, 60];
  const plansByDuration = Object.fromEntries(
    durations.map((dur): [TrainingDuration, ResolvedSessionPlan] => {
      const v2Slice = sliceV2SessionDeterministic(
        workout.track,
        workout.level,
        workout.day_number,
        dur
      );

      if (v2Slice && !v2Slice.isRestDay) {
        const warmupSet = new Set(v2Slice.warmupSlugs);
        const mainSet = new Set(v2Slice.mainSlugs);
        const cooldownSet = new Set(v2Slice.cooldownSlugs);

        const warmupSteps = v2Slice.warmupSlugs
          .map((slug, idx) => {
            const ex = resolveBySlug(slug);
            if (!ex) return null;
            const { altEx, altVideoUrl } = resolveSwapAlt(
              slug,
              "warmup",
              warmupSet,
              idx
            );
            return {
              id: `v2-wu-${dur}-${idx}-${slug}`,
              exercise: ex,
              prepSeconds: v2Slice.prepSeconds,
              durationSeconds: v2Slice.warmupWorkSeconds,
              substitutedFromName: null,
              signedVideoUrl: resolveVideoForExercise(ex),
              easierAlternativeExercise: altEx,
              easierAlternativeVideoUrl: altVideoUrl,
            };
          })
          .filter((s): s is NonNullable<typeof s> => s !== null);

        const mainExercises = v2Slice.mainSlugs
          .map((slug, idx) => {
            const origEx = resolveBySlug(slug);
            if (!origEx) return null;

            const lowImpactV2 =
              enforceNoJumping && origEx.requires_jumping
                ? resolveV2LowImpactAlternative(slug)
                : null;
            const lowImpactDb = lowImpactV2
              ? toDbExerciseShape(
                  lowImpactV2,
                  exerciseBySlug.get(lowImpactV2.id) ?? null
                )
              : null;

            const activeEx = lowImpactDb ?? origEx;
            const substitutedFromName = lowImpactDb ? origEx.name_ar : null;
            const substitutionReason = lowImpactDb
              ? "بديل منخفض التأثير بدون قفز"
              : null;

            const { altEx, altVideoUrl } = resolveSwapAlt(
              activeEx.slug ?? slug,
              "main",
              mainSet,
              idx
            );
            return {
              configId: `v2-main-${dur}-${idx}-${slug}`,
              originalExercise: origEx,
              exercise: activeEx,
              sets: v2Slice.mainRounds,
              reps: null,
              prepSeconds: v2Slice.prepSeconds,
              workSeconds: v2Slice.workSeconds,
              restBetweenSets: v2Slice.restSeconds,
              restAfterExercise: v2Slice.restSeconds,
              substitutedFromName,
              substitutionReason,
              changeType: lowImpactDb ? ("easier_regression" as const) : null,
              excluded: false,
              excludedReason: null,
              signedVideoUrl: resolveVideoForExercise(activeEx),
              easierAlternativeExercise: altEx,
              easierAlternativeVideoUrl: altVideoUrl,
            };
          })
          .filter((s): s is NonNullable<typeof s> => s !== null);

        const cooldownSteps = v2Slice.cooldownSlugs
          .map((slug, idx) => {
            const ex = resolveBySlug(slug);
            if (!ex) return null;
            const { altEx, altVideoUrl } = resolveSwapAlt(
              slug,
              "cooldown",
              cooldownSet,
              idx
            );
            return {
              id: `v2-cd-${dur}-${idx}-${slug}`,
              exercise: ex,
              prepSeconds: v2Slice.prepSeconds,
              durationSeconds: v2Slice.cooldownWorkSeconds,
              substitutedFromName: null,
              signedVideoUrl: resolveVideoForExercise(ex),
              easierAlternativeExercise: altEx,
              easierAlternativeVideoUrl: altVideoUrl,
            };
          })
          .filter((s): s is NonNullable<typeof s> => s !== null);

        const warmupTotalSeconds = warmupSteps.reduce(
          (sum, s) => sum + s.durationSeconds,
          0
        );
        const cooldownTotalSeconds = cooldownSteps.reduce(
          (sum, s) => sum + s.durationSeconds,
          0
        );

        return [
          dur,
          {
            durationMinutes: dur,
            activeRestrictions,
            warmupSkipped: warmupSteps.length === 0,
            cooldownSkipped: cooldownSteps.length === 0,
            isActiveRecovery: v2Slice.isActiveRecovery,
            circuitRounds: v2Slice.mainRounds,
            warmupSteps,
            warmupTotalSeconds,
            mainExercises,
            excludedExercises: [],
            cooldownSteps,
            cooldownTotalSeconds,
            mainEstimatedSeconds:
              v2Slice.totalExpectedSeconds -
              warmupTotalSeconds -
              cooldownTotalSeconds,
            totalEstimatedSeconds: v2Slice.totalExpectedSeconds,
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

  return (
    <WorkoutSessionClient
      userId={user.id}
      workout={workout}
      initialDuration={initialDuration}
      plansByDuration={plansByDuration}
      planMeta={{
        title:
          matchedProgram?.title ??
          (workout.track === "fat_loss"
            ? "خطة التخسيس وحرق الدهون"
            : "خطة الجسم بالكامل وبناء العضلات"),
        goalAr:
          matchedProgram?.goal_ar ??
          matchedProgram?.description ??
          "برنامج منزلي متدرج بدون معدات",
        level: workout.level,
        dayNumber: workout.day_number,
        weekPhase: workout.week_phase ?? null,
        coverImageUrl,
        fallbackCoverUrl,
      }}
    />
  );
}
