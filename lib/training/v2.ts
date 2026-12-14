import playerConfigData from "@/data/player_and_progression_config.json";
import exercisesData from "@/data/exercises.json";
import plansData from "@/data/plans_and_sessions.json";
import type {
  Exercise,
  ExerciseCategory,
  FitnessLevel,
  Track,
  TrainingDuration,
} from "@/types/database";

export interface V2Exercise {
  id: string;
  name_ar: string;
  name_en: string;
  short_description: string;
  primary_muscle: string;
  secondary_muscles: string[];
  difficulty: "مبتدئ" | "متوسط" | "متقدم";
  exercise_type: string;
  equipment: string;
  steps: string[];
  prep_duration_sec: number;
  work_duration_sec: number;
  rest_duration_sec: number;
  video_url: string | null;
  video_license: string | null;
  easier_alternative_id: string | null;
  safety_and_common_mistakes: string;
}

export interface V2PlanDay {
  day: number;
  type: "training" | "rest" | "active_recovery";
  title_ar: string;
  goal_ar: string;
  work_sec: number;
  rest_sec: number;
  rounds: {
    "15": number;
    "30": number;
    "45": number;
  };
  total_sec: {
    "15": number;
    "30": number;
    "45": number;
  };
  exercise_ids: string[];
}

export interface V2Plan {
  id: string;
  name_ar: string;
  goal: "muscle_gain" | "fat_loss";
  level: FitnessLevel;
  days: V2PlanDay[];
}

export const V2_PLAYER_CONFIG = playerConfigData.player_config;
export const V2_DURATION_TEMPLATES = playerConfigData.duration_templates;
export const V2_PROGRESSION_RULES = playerConfigData.progression_rules;

export function cleanVideoUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const mdMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(trimmed);
  const url = mdMatch ? mdMatch[2].trim() : trimmed;
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return null;
  }
  return url;
}

export const V2_EXERCISES: V2Exercise[] = (exercisesData.exercises as V2Exercise[]).map(
  (ex) => ({
    ...ex,
    video_url: cleanVideoUrl(ex.video_url),
  })
);

export const V2_PLANS: V2Plan[] = plansData.plans as V2Plan[];

const EXERCISE_BY_SLUG = new Map<string, V2Exercise>(
  V2_EXERCISES.map((ex) => [ex.id, ex])
);

const PLAN_BY_ID = new Map<string, V2Plan>(V2_PLANS.map((p) => [p.id, p]));

export function getV2ExerciseBySlug(slug: string | null | undefined): V2Exercise | null {
  if (!slug) return null;
  return EXERCISE_BY_SLUG.get(slug) ?? null;
}

export function getV2EasierAlternative(slug: string | null | undefined): V2Exercise | null {
  const current = getV2ExerciseBySlug(slug);
  if (!current?.easier_alternative_id) return null;
  return EXERCISE_BY_SLUG.get(current.easier_alternative_id) ?? null;
}

export function getV2PlanId(track: Track | string | null | undefined, level: FitnessLevel | string | null | undefined): string {
  const safeTrack = track === "fat_loss" ? "fatloss" : "muscle";
  const safeLevel =
    level === "intermediate" || level === "advanced" ? level : "beginner";
  return `plan_${safeTrack}_${safeLevel}`;
}

export function getV2Plan(planId: string | null | undefined): V2Plan | null {
  if (!planId) return null;
  return PLAN_BY_ID.get(planId) ?? null;
}

export function getV2PlanForTrackAndLevel(
  track: Track | string | null | undefined,
  level: FitnessLevel | string | null | undefined
): V2Plan {
  const planId = getV2PlanId(track, level);
  return PLAN_BY_ID.get(planId) ?? V2_PLANS[0];
}

export function getV2PlanDay(
  track: Track | string | null | undefined,
  level: FitnessLevel | string | null | undefined,
  dayNumber: number
): { plan: V2Plan; day: V2PlanDay | null } {
  const plan = getV2PlanForTrackAndLevel(track, level);
  const day = plan.days.find((d) => d.day === dayNumber) ?? null;
  return { plan, day };
}

export function mapDifficultyArToLevel(difficultyAr: string): FitnessLevel {
  if (difficultyAr === "متقدم") return "advanced";
  if (difficultyAr === "متوسط") return "intermediate";
  return "beginner";
}

export function inferCategoryFromV2Slug(slug: string, exType: string): ExerciseCategory {
  if (slug.startsWith("ex_warmup_")) return "warmup";
  if (slug.startsWith("ex_cool_") || slug.startsWith("ex_mob_")) return "cooldown";
  if (slug.startsWith("ex_chest_")) return "chest";
  if (slug.startsWith("ex_back_")) return "back";
  if (slug.startsWith("ex_shld_")) return "shoulders";
  if (slug.startsWith("ex_core_")) return "core";
  if (slug.startsWith("ex_legs_")) return "legs";
  if (slug.startsWith("ex_glutes_")) return "glutes_hamstrings";
  if (slug.startsWith("ex_cardio_")) return "cardio";
  if (slug.startsWith("ex_full_")) return "full_body";
  if (slug.startsWith("ex_arms_")) {
    return slug.includes("tricep") ? "triceps" : "biceps";
  }
  if (exType === "إحماء") return "warmup";
  if (exType === "تهدئة" || exType === "مرونة") return "cooldown";
  if (exType === "لياقة") return "cardio";
  return "full_body";
}

export function toDbExerciseShape(
  v2Ex: V2Exercise,
  override?: Exercise | null
): Exercise {
  const level = mapDifficultyArToLevel(v2Ex.difficulty);
  const category = inferCategoryFromV2Slug(v2Ex.id, v2Ex.exercise_type);
  const videoUrl = override?.media_url
    ? cleanVideoUrl(override.media_url)
    : cleanVideoUrl(v2Ex.video_url);

  return {
    id: override?.id ?? v2Ex.id,
    slug: v2Ex.id,
    workout_id: override?.workout_id ?? null,
    name_ar: override?.name_ar ?? v2Ex.name_ar,
    name_en: override?.name_en ?? v2Ex.name_en,
    short_description: override?.short_description ?? v2Ex.short_description,
    category: override?.category ?? category,
    media_url: videoUrl,
    prep_duration_sec:
      override?.prep_duration_sec ?? v2Ex.prep_duration_sec ?? V2_PLAYER_CONFIG.prep_duration_sec,
    work_seconds: override?.work_seconds ?? v2Ex.work_duration_sec,
    rest_seconds: override?.rest_seconds ?? v2Ex.rest_duration_sec ?? V2_PLAYER_CONFIG.default_rest_duration_sec,
    order_index: override?.order_index ?? 0,
    instructions: override?.instructions ?? v2Ex.steps.join("\n"),
    description_ar: override?.description_ar ?? v2Ex.short_description,
    execution_steps:
      override?.execution_steps && override.execution_steps.length > 0
        ? override.execution_steps
        : v2Ex.steps,
    safety_tags: override?.safety_tags ?? [],
    target_muscle: override?.target_muscle ?? v2Ex.primary_muscle,
    secondary_muscles:
      override?.secondary_muscles && override.secondary_muscles.length > 0
        ? override.secondary_muscles
        : v2Ex.secondary_muscles,
    difficulty: override?.difficulty ?? level,
    movement_type: override?.movement_type ?? v2Ex.exercise_type,
    equipment: override?.equipment ?? v2Ex.equipment,
    common_mistakes: override?.common_mistakes ?? v2Ex.safety_and_common_mistakes,
    easier_alternative_id:
      override?.easier_alternative_id ?? v2Ex.easier_alternative_id,
    video_license: override?.video_license ?? v2Ex.video_license,
    video_status: videoUrl ? "approved" : override?.video_status ?? "none",
    status: "published",
    movement_group:
      category === "warmup"
        ? "warmup"
        : category === "cooldown"
          ? "cooldown"
          : "basic",
    is_published: true,
  };
}

export interface DeterministicSliceResult {
  plan: V2Plan;
  day: V2PlanDay;
  durationMinutes: TrainingDuration;
  isRestDay: boolean;
  isActiveRecovery: boolean;
  prepSeconds: number;
  workSeconds: number;
  restSeconds: number;
  mainRounds: number;
  warmupSlugs: string[];
  mainSlugs: string[];
  cooldownSlugs: string[];
  totalExpectedSeconds: number;
}

/**
 * 100% deterministic session generator from JSON rules (no Math.random).
 * Identical plan + duration + day always produces the identical exercise list and order.
 */
export function sliceV2SessionDeterministic(
  track: Track | string | null | undefined,
  level: FitnessLevel | string | null | undefined,
  dayNumber: number,
  durationMinutes: TrainingDuration
): DeterministicSliceResult | null {
  const { plan, day } = getV2PlanDay(track, level, dayNumber);
  if (!day) return null;

  const prepSeconds = V2_PLAYER_CONFIG.prep_duration_sec;
  const restSeconds = day.rest_sec || V2_PLAYER_CONFIG.default_rest_duration_sec;

  if (day.type === "rest") {
    return {
      plan,
      day,
      durationMinutes,
      isRestDay: true,
      isActiveRecovery: false,
      prepSeconds,
      workSeconds: 0,
      restSeconds: 0,
      mainRounds: 0,
      warmupSlugs: [],
      mainSlugs: [],
      cooldownSlugs: [],
      totalExpectedSeconds: 0,
    };
  }

  if (day.type === "active_recovery") {
    const sliceEnd = durationMinutes === 45 ? 6 : 5;
    const rounds =
      durationMinutes === 15
        ? day.rounds["15"] || V2_DURATION_TEMPLATES["15"].recovery_rounds
        : durationMinutes === 30
          ? day.rounds["30"] || V2_DURATION_TEMPLATES["30"].recovery_rounds
          : day.rounds["45"] || V2_DURATION_TEMPLATES["45"].recovery_rounds;

    return {
      plan,
      day,
      durationMinutes,
      isRestDay: false,
      isActiveRecovery: true,
      prepSeconds,
      workSeconds: day.work_sec || 30,
      restSeconds,
      mainRounds: rounds,
      warmupSlugs: [],
      mainSlugs: day.exercise_ids.slice(0, sliceEnd),
      cooldownSlugs: [],
      totalExpectedSeconds: day.total_sec[String(durationMinutes) as "15" | "30" | "45"] ?? 0,
    };
  }

  // Regular training day deterministic slice
  const durKey = String(durationMinutes) as "15" | "30" | "45";
  const mainRounds = day.rounds[durKey];
  let warmupSlugs: string[] = [];
  let mainSlugs: string[] = [];
  let cooldownSlugs: string[] = [];

  if (durationMinutes === 15) {
    warmupSlugs = [...V2_DURATION_TEMPLATES["15"].warmup_ids];
    mainSlugs = day.exercise_ids.slice(0, 3);
    cooldownSlugs = [...V2_DURATION_TEMPLATES["15"].cooldown_ids];
  } else if (durationMinutes === 30) {
    warmupSlugs = [...V2_DURATION_TEMPLATES["30"].warmup_ids];
    mainSlugs = day.exercise_ids.slice(0, 5);
    cooldownSlugs = [...V2_DURATION_TEMPLATES["30"].cooldown_ids];
  } else {
    warmupSlugs = [...V2_DURATION_TEMPLATES["45"].warmup_ids];
    if (day.work_sec >= V2_DURATION_TEMPLATES["45"].high_work_mode_min_work_sec) {
      mainSlugs = day.exercise_ids.slice(0, 7);
      cooldownSlugs = [...V2_DURATION_TEMPLATES["45"].high_work_mode.cooldown_ids];
    } else {
      mainSlugs = day.exercise_ids.slice(0, 6);
      cooldownSlugs = [...V2_DURATION_TEMPLATES["45"].standard_mode.cooldown_ids];
    }
  }

  return {
    plan,
    day,
    durationMinutes,
    isRestDay: false,
    isActiveRecovery: false,
    prepSeconds,
    workSeconds: day.work_sec,
    restSeconds,
    mainRounds,
    warmupSlugs,
    mainSlugs,
    cooldownSlugs,
    totalExpectedSeconds: day.total_sec[durKey] ?? 0,
  };
}
