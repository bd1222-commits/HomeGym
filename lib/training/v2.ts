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

export const V2_PLAYER_CONFIG = {
  sequence: ["PREVIEW", "PREP_10S", "WARMUP", "WORK", "REST_30S", "COOLDOWN"],
  prep_duration_sec: 10,
  default_rest_duration_sec: 30,
  rest_extension_increment_sec: 15,
  max_rest_extensions_per_set: 3,
  block_transition_sec: 10,
  skip_exercise_allowed: true,
  skip_prep_allowed: true,
  omit_rest_after_final_exercise: true,
  warmup_fixed_work_sec: 40,
  cooldown_fixed_work_sec: 40,
} as const;

export const V2_EXERCISES: V2Exercise[] = [];
export const V2_PLANS: V2Plan[] = [];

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

export function getV2ExerciseBySlug(
  _slug: string | null | undefined
): V2Exercise | null {
  return null;
}

export function getV2EasierAlternative(
  _slug: string | null | undefined
): V2Exercise | null {
  return null;
}

export function resolveV2LowImpactAlternative(
  _slug: string | null | undefined
): V2Exercise | null {
  return null;
}

export function getV2PlanId(
  track: Track | string | null | undefined,
  level: FitnessLevel | string | null | undefined
): string {
  const safeTrack = track === "fat_loss" ? "fat-loss" : "muscle-gain";
  const safeLevel =
    level === "intermediate" || level === "advanced" ? level : "beginner";
  return `${safeTrack}-${safeLevel}`;
}

export function getV2Plan(_planId: string | null | undefined): V2Plan | null {
  return null;
}

export function getV2PlanForTrackAndLevel(
  _track: Track | string | null | undefined,
  _level: FitnessLevel | string | null | undefined
): V2Plan | null {
  return null;
}

export function getV2PlanDay(
  _track: Track | string | null | undefined,
  _level: FitnessLevel | string | null | undefined,
  _dayNumber: number
): { plan: V2Plan | null; day: V2PlanDay | null } {
  return { plan: null, day: null };
}

export function mapDifficultyArToLevel(difficultyAr: string): FitnessLevel {
  if (difficultyAr === "متقدم") return "advanced";
  if (difficultyAr === "متوسط") return "intermediate";
  return "beginner";
}

export function inferCategoryFromV2Slug(
  _slug: string,
  exType: string
): ExerciseCategory {
  if (exType === "إحماء" || exType === "warmup") return "warmup";
  if (exType === "تهدئة" || exType === "مرونة" || exType === "cooldown") {
    return "cooldown";
  }
  if (exType === "لياقة" || exType === "cardio") return "cardio";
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
      override?.prep_duration_sec ??
      v2Ex.prep_duration_sec ??
      V2_PLAYER_CONFIG.prep_duration_sec,
    work_seconds: override?.work_seconds ?? v2Ex.work_duration_sec,
    rest_seconds:
      override?.rest_seconds ??
      v2Ex.rest_duration_sec ??
      V2_PLAYER_CONFIG.default_rest_duration_sec,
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
    requires_jumping:
      override?.requires_jumping ?? v2Ex.requires_jumping ?? false,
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

export function sliceV2SessionDeterministic(
  _track: Track | string | null | undefined,
  _level: FitnessLevel | string | null | undefined,
  _dayNumber: number,
  _durationMinutes: TrainingDuration
): DeterministicSliceResult | null {
  return null;
}
