import playerConfigData from "@/data/player_and_progression_config.json";
import exercisesData from "@/data/exercises.json";
import plansData from "@/data/plans_and_sessions.json";
import { getDurationForLevel } from "@/lib/training/constants";
import type {
  Exercise,
  ExerciseCategory,
  FitnessLevel,
  RestrictionType,
  SafetyTag,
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
  safety_tags?: SafetyTag[];
  restricted_joints?: RestrictionType[];
  requires_jumping?: boolean;
  impact_level?: "low" | "moderate" | "high";
}

export interface V2PlanDay {
  day: number;
  type: "training" | "rest" | "active_recovery";
  title_ar: string;
  goal_ar: string;
  work_sec: number;
  rest_sec: number;
  warmup_work_sec?: number;
  cooldown_work_sec?: number;
  rounds: Record<string, number>;
  total_sec: Record<string, number>;
  warmup_ids?: string[];
  exercise_ids: string[];
  cooldown_ids?: string[];
}

export interface V2Plan {
  id: string;
  name_ar: string;
  goal: "full_body" | "fat_loss" | "muscle_gain";
  level: FitnessLevel;
  duration_minutes: TrainingDuration;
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

/**
 * Resolves a jumping/high-impact exercise to a guaranteed non-jumping,
 * low-impact alternative by walking `easier_alternative_id` safely.
 */
export function resolveV2LowImpactAlternative(
  slug: string | null | undefined
): V2Exercise | null {
  const initial = getV2ExerciseBySlug(slug);
  if (!initial) return null;
  if (!initial.requires_jumping) return initial;

  let current: V2Exercise = initial;
  const visited = new Set<string>([current.id]);
  for (let hop = 0; hop < 4; hop++) {
    const altId = current.easier_alternative_id;
    if (!altId || visited.has(altId)) break;
    const next: V2Exercise | undefined = EXERCISE_BY_SLUG.get(altId);
    if (!next) break;
    visited.add(next.id);
    current = next;
    if (!current.requires_jumping) {
      return current;
    }
  }

  return current.requires_jumping ? null : current;
}

export function getV2PlanId(
  track: Track | string | null | undefined,
  level: FitnessLevel | string | null | undefined
): string {
  const safeTrack = track === "fat_loss" ? "fatloss" : "fullbody";
  const safeLevel =
    level === "intermediate" || level === "advanced" ? level : "beginner";
  return `plan_${safeTrack}_${safeLevel}`;
}

export function getV2Plan(planId: string | null | undefined): V2Plan | null {
  if (!planId) return null;
  if (PLAN_BY_ID.has(planId)) return PLAN_BY_ID.get(planId) ?? null;
  if (planId.startsWith("plan_muscle_")) {
    const mapped = planId.replace("plan_muscle_", "plan_fullbody_");
    return PLAN_BY_ID.get(mapped) ?? null;
  }
  return null;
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

const WARMUP_SLUGS = new Set([
  "arm-circles-clockwise",
  "arm-scissors",
  "arm-swings-lateral-steps",
  "torso-twist",
  "trunk-rotation",
  "standing-side-bend",
  "claps-over-head",
  "single-leg-hip-rotation",
]);

const COOLDOWN_SLUGS = new Set([
  "childs-pose",
  "forward-bend",
  "quad-stretch-wall",
  "calf-stretch",
  "shoulder-stretch",
  "triceps-stretch",
  "standing-biceps-stretch",
]);

export function inferCategoryFromV2Slug(slug: string, exType: string): ExerciseCategory {
  if (WARMUP_SLUGS.has(slug) || exType === "إحماء") return "warmup";
  if (COOLDOWN_SLUGS.has(slug) || exType === "تهدئة" || exType === "مرونة") return "cooldown";
  if (slug.includes("push-up")) {
    return slug.includes("pike") ? "shoulders" : "chest";
  }
  if (slug.includes("triceps")) return "triceps";
  if (slug.includes("curl")) return "biceps";
  if (slug.includes("rhomboid") || slug.includes("back-bow")) return "back";
  if (slug.includes("shoulder") || slug.includes("plank-to-pike")) return "shoulders";
  if (
    slug.includes("plank") ||
    slug.includes("crunch") ||
    slug.includes("oblique") ||
    slug.includes("twist") ||
    slug.includes("dead-bug") ||
    slug.includes("leg-raises") ||
    slug.includes("heel-touch") ||
    slug.includes("flutter-kicks") ||
    slug.includes("frog-press")
  ) {
    return "core";
  }
  if (
    slug.includes("glute") ||
    slug.includes("donkey-kicks") ||
    slug.includes("butt-bridge") ||
    slug.includes("hip-hinge") ||
    slug.includes("deadlift")
  ) {
    return "glutes_hamstrings";
  }
  if (slug.includes("squat") || slug.includes("lunge") || slug.includes("calf")) {
    return "legs";
  }
  if (
    slug.includes("stepping") ||
    slug.includes("jacks") ||
    slug.includes("climber") ||
    slug.includes("hooks") ||
    slug.includes("jumps") ||
    slug.includes("high-knee")
  ) {
    return "cardio";
  }
  if (exType === "لياقة") return "cardio";
  return "full_body";
}

export function toDbExerciseShape(
  v2Ex: V2Exercise,
  override?: Exercise | null
): Exercise {
  const level = mapDifficultyArToLevel(v2Ex.difficulty);
  const category = inferCategoryFromV2Slug(v2Ex.id, v2Ex.exercise_type);
  const videoUrl = override?.video_url
    ? cleanVideoUrl(override.video_url)
    : override?.media_url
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
    video_url: videoUrl,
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
    safety_tags: override?.safety_tags ?? v2Ex.safety_tags ?? [],
    target_muscle: override?.target_muscle ?? v2Ex.primary_muscle,
    secondary_muscles:
      override?.secondary_muscles && override.secondary_muscles.length > 0
        ? override.secondary_muscles
        : v2Ex.secondary_muscles,
    difficulty: override?.difficulty ?? level,
    movement_type: override?.movement_type ?? v2Ex.exercise_type,
    equipment: override?.equipment ?? v2Ex.equipment,
    common_mistakes: override?.common_mistakes ?? v2Ex.safety_and_common_mistakes,
    restricted_joints: override?.restricted_joints ?? v2Ex.restricted_joints ?? [],
    requires_jumping: override?.requires_jumping ?? v2Ex.requires_jumping ?? false,
    impact_level: override?.impact_level ?? v2Ex.impact_level ?? "low",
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
  warmupWorkSeconds: number;
  cooldownWorkSeconds: number;
  mainRounds: number;
  warmupSlugs: string[];
  mainSlugs: string[];
  cooldownSlugs: string[];
  totalExpectedSeconds: number;
}

/**
 * 100% deterministic session generator from v3 JSON rules (no Math.random).
 * Each plan is tied automatically to its level duration (20 / 40 / 60m),
 * while also supporting previewing any duration cleanly.
 */
export function sliceV2SessionDeterministic(
  track: Track | string | null | undefined,
  level: FitnessLevel | string | null | undefined,
  dayNumber: number,
  durationMinutes: TrainingDuration
): DeterministicSliceResult | null {
  const { plan, day } = getV2PlanDay(track, level, dayNumber);
  if (!day) return null;

  const prepSeconds = V2_PLAYER_CONFIG.prep_duration_sec; // 10s
  const restSeconds = day.rest_sec || V2_PLAYER_CONFIG.default_rest_duration_sec; // 30s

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
      warmupWorkSeconds: 0,
      cooldownWorkSeconds: 0,
      mainRounds: 0,
      warmupSlugs: [],
      mainSlugs: [],
      cooldownSlugs: [],
      totalExpectedSeconds: 0,
    };
  }

  const durKey = String(durationMinutes) as "20" | "40" | "60";
  const tmpl = V2_DURATION_TEMPLATES[durKey] ?? V2_DURATION_TEMPLATES[String(getDurationForLevel(level)) as "20" | "40" | "60"];

  const warmupWorkSeconds = day.warmup_work_sec ?? tmpl.warmup_work_sec;
  const cooldownWorkSeconds = day.cooldown_work_sec ?? tmpl.cooldown_work_sec;
  const mainRounds = day.rounds?.[durKey] ?? tmpl.main_rounds;
  const workSeconds = day.work_sec || tmpl.work_sec;

  const warmupSlugs =
    day.warmup_ids && day.warmup_ids.length > 0
      ? day.warmup_ids.slice(0, tmpl.warmup_count)
      : [...tmpl.warmup_ids];

  const mainSlugs = day.exercise_ids.slice(0, Math.min(day.exercise_ids.length, tmpl.main_exercise_count));

  const cooldownSlugs =
    day.cooldown_ids && day.cooldown_ids.length > 0
      ? day.cooldown_ids.slice(0, tmpl.cooldown_count)
      : [...tmpl.cooldown_ids];

  const totalSets = mainSlugs.length * mainRounds;
  const computedMain =
    totalSets > 0
      ? totalSets * workSeconds + Math.max(0, totalSets - 1) * restSeconds
      : 0;
  const totalExpectedSeconds =
    day.total_sec?.[durKey] ??
    prepSeconds +
      warmupSlugs.length * warmupWorkSeconds +
      computedMain +
      cooldownSlugs.length * cooldownWorkSeconds;

  return {
    plan,
    day,
    durationMinutes,
    isRestDay: false,
    isActiveRecovery: day.type === "active_recovery",
    prepSeconds,
    workSeconds,
    restSeconds,
    warmupWorkSeconds,
    cooldownWorkSeconds,
    mainRounds,
    warmupSlugs,
    mainSlugs,
    cooldownSlugs,
    totalExpectedSeconds,
  };
}
