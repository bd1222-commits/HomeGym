import type { FitnessLevel, Track, TrainingDuration } from "@/types/database";

export type WorkoutCoverKey =
  | "fat-loss-beginner"
  | "fat-loss-intermediate"
  | "fat-loss-advanced"
  | "full-body-beginner"
  | "full-body-intermediate"
  | "full-body-advanced";

export type WorkoutCoverOverrides = Partial<Record<WorkoutCoverKey, string>>;

export const WORKOUT_COVER_APP_SETTING_KEY = "workout_cover_images";

export interface WorkoutCoverPlanSpec {
  key: WorkoutCoverKey;
  track: Track;
  level: FitnessLevel;
  durationMinutes: TrainingDuration;
  lightningCount: 1 | 2 | 3;
  titleAr: string;
  shortLevelAr: string;
  trackTitleAr: string;
  defaultImageUrl: string;
}

export const WORKOUT_COVER_SPECS: readonly WorkoutCoverPlanSpec[] = [
  {
    key: "fat-loss-beginner",
    track: "fat_loss",
    level: "beginner",
    durationMinutes: 20,
    lightningCount: 1,
    titleAr: "التخسيس — مبتدئ",
    shortLevelAr: "مبتدئ",
    trackTitleAr: "التخسيس",
    defaultImageUrl: "/images/workouts/fat-loss-beginner.jpg",
  },
  {
    key: "fat-loss-intermediate",
    track: "fat_loss",
    level: "intermediate",
    durationMinutes: 40,
    lightningCount: 2,
    titleAr: "التخسيس — متوسط",
    shortLevelAr: "متوسط",
    trackTitleAr: "التخسيس",
    defaultImageUrl: "/images/workouts/fat-loss-intermediate.jpg",
  },
  {
    key: "fat-loss-advanced",
    track: "fat_loss",
    level: "advanced",
    durationMinutes: 60,
    lightningCount: 3,
    titleAr: "التخسيس — متقدم",
    shortLevelAr: "متقدم",
    trackTitleAr: "التخسيس",
    defaultImageUrl: "/images/workouts/fat-loss-advanced.jpg",
  },
  {
    key: "full-body-beginner",
    track: "muscle",
    level: "beginner",
    durationMinutes: 20,
    lightningCount: 1,
    titleAr: "الجسم بالكامل — مبتدئ",
    shortLevelAr: "مبتدئ",
    trackTitleAr: "الجسم بالكامل",
    defaultImageUrl: "/images/workouts/full-body-beginner.jpg",
  },
  {
    key: "full-body-intermediate",
    track: "muscle",
    level: "intermediate",
    durationMinutes: 40,
    lightningCount: 2,
    titleAr: "الجسم بالكامل — متوسط",
    shortLevelAr: "متوسط",
    trackTitleAr: "الجسم بالكامل",
    defaultImageUrl: "/images/workouts/full-body-intermediate.jpg",
  },
  {
    key: "full-body-advanced",
    track: "muscle",
    level: "advanced",
    durationMinutes: 60,
    lightningCount: 3,
    titleAr: "الجسم بالكامل — متقدم",
    shortLevelAr: "متقدم",
    trackTitleAr: "الجسم بالكامل",
    defaultImageUrl: "/images/workouts/full-body-advanced.jpg",
  },
] as const;

export const DEFAULT_WORKOUT_COVERS: Record<WorkoutCoverKey, string> = {
  "fat-loss-beginner": "/images/workouts/fat-loss-beginner.jpg",
  "fat-loss-intermediate": "/images/workouts/fat-loss-intermediate.jpg",
  "fat-loss-advanced": "/images/workouts/fat-loss-advanced.jpg",
  "full-body-beginner": "/images/workouts/full-body-beginner.jpg",
  "full-body-intermediate": "/images/workouts/full-body-intermediate.jpg",
  "full-body-advanced": "/images/workouts/full-body-advanced.jpg",
};

const VALID_COVER_KEYS = new Set<string>(Object.keys(DEFAULT_WORKOUT_COVERS));

export function normalizeSafeImageUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

export function getWorkoutCoverKey(
  track: Track | string | null | undefined,
  level: FitnessLevel | string | null | undefined
): WorkoutCoverKey {
  const safeTrack = track === "fat_loss" ? "fat-loss" : "full-body";
  const safeLevel: FitnessLevel =
    level === "advanced"
      ? "advanced"
      : level === "intermediate"
        ? "intermediate"
        : "beginner";
  return `${safeTrack}-${safeLevel}` as WorkoutCoverKey;
}

export function mergeWorkoutCoverOverrides(raw: unknown): WorkoutCoverOverrides {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const result: WorkoutCoverOverrides = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_COVER_KEYS.has(k)) continue;
    const safeUrl = normalizeSafeImageUrl(v);
    if (safeUrl) {
      result[k as WorkoutCoverKey] = safeUrl;
    }
  }
  return result;
}

export function resolveWorkoutCoverUrl(
  track: Track | string | null | undefined,
  level: FitnessLevel | string | null | undefined,
  overrides?: WorkoutCoverOverrides | null,
  programThumbnailUrl?: string | null
): string {
  const key = getWorkoutCoverKey(track, level);
  const overrideUrl = normalizeSafeImageUrl(overrides?.[key]);
  if (overrideUrl) return overrideUrl;

  const programUrl = normalizeSafeImageUrl(programThumbnailUrl);
  if (programUrl) return programUrl;

  return DEFAULT_WORKOUT_COVERS[key];
}
