import type {
  ExerciseCategory,
  ExercisePublishStatus,
  RestrictionType,
  SafetyTag,
  TrainingDuration,
  VideoStatus,
} from "@/types/database";

export const EXERCISE_CATEGORIES: Array<{
  id: ExerciseCategory;
  label: string;
  order: number;
}> = [
  { id: "chest", label: "الصدر", order: 1 },
  { id: "back", label: "الظهر", order: 2 },
  { id: "shoulders", label: "الأكتاف", order: 3 },
  { id: "biceps", label: "البايسبس", order: 4 },
  { id: "triceps", label: "الترايسبس", order: 5 },
  { id: "core", label: "البطن والعضلات الأساسية", order: 6 },
  { id: "legs", label: "الأرجل", order: 7 },
  { id: "glutes_hamstrings", label: "المؤخرة والفخذ الخلفي", order: 8 },
  { id: "cardio", label: "الكارديو", order: 9 },
  { id: "full_body", label: "الجسم الكامل", order: 10 },
  { id: "fat_loss", label: "حرق الدهون", order: 11 },
  { id: "warmup", label: "الإحماء والحركة", order: 12 },
  { id: "cooldown", label: "التهدئة والإطالة", order: 13 },
];

export const CATEGORY_LABEL_MAP: Record<ExerciseCategory, string> =
  Object.fromEntries(
    EXERCISE_CATEGORIES.map((c) => [c.id, c.label])
  ) as Record<ExerciseCategory, string>;

export const RESTRICTION_LABELS: Record<RestrictionType, string> = {
  knee: "تجنب إجهاد الركبة",
  lower_back: "حماية أسفل الظهر",
  wrist: "تجنب تحميل المعصم",
  jumping: "بدون قفز",
};

export const SAFETY_TAG_TO_RESTRICTION: Record<SafetyTag, RestrictionType> = {
  knee_friendly: "knee",
  back_friendly: "lower_back",
  wrist_friendly: "wrist",
  no_jumping: "jumping",
};

export const RESTRICTION_TO_SAFETY_TAG: Record<RestrictionType, SafetyTag> = {
  knee: "knee_friendly",
  lower_back: "back_friendly",
  wrist: "wrist_friendly",
  jumping: "no_jumping",
};

export type { TrainingDuration };

export const LEVEL_DURATION_MAP: Record<"beginner" | "intermediate" | "advanced", TrainingDuration> = {
  beginner: 20,
  intermediate: 40,
  advanced: 60,
};

export function getDurationForLevel(
  level: string | null | undefined
): TrainingDuration {
  if (level === "advanced") return 60;
  if (level === "intermediate") return 40;
  return 20;
}

export function normalizeTrainingDuration(
  raw: number | string | null | undefined,
  fallbackLevel?: string | null
): TrainingDuration {
  const n = Number(raw);
  if (n === 20 || n === 40 || n === 60) return n;
  if (n === 15) return 20;
  if (n === 30) return 40;
  if (n === 45) return 60;
  return getDurationForLevel(fallbackLevel);
}

export const TRAINING_DURATION_OPTIONS: Array<{
  minutes: TrainingDuration;
  label: string;
  subtitle: string;
}> = [
  { minutes: 20, label: "20 دقيقة", subtitle: "المستوى المبتدئ — تأسيس وتدرج آمن" },
  { minutes: 40, label: "40 دقيقة", subtitle: "المستوى المتوسط — حجم وتوازن أعلى" },
  { minutes: 60, label: "60 دقيقة", subtitle: "المستوى المتقدم — تحدٍ كامل وشامل" },
];

export const VIDEO_STATUS_LABELS: Record<VideoStatus, string> = {
  none: "لم تتم إضافة الفيديو",
  uploaded: "الفيديو مرفوع",
  pending_review: "الفيديو قيد المراجعة",
  approved: "الفيديو معتمد",
  inactive: "الفيديو غير نشط",
};

export const EXERCISE_STATUS_LABELS: Record<ExercisePublishStatus, string> = {
  draft: "مسودة",
  published: "منشور",
  inactive: "غير نشط",
  archived: "مؤرشف",
};

export const WARMUP_TYPE_LABELS: Record<string, string> = {
  full_body: "إحماء الجسم بالكامل",
  upper_body: "إحماء الجزء العلوي",
  chest_shoulders_arms: "إحماء الصدر والأكتاف والذراعين",
  back: "إحماء الظهر",
  legs: "إحماء الأرجل",
  glutes_hips: "إحماء المؤخرة والوركين",
  core: "إحماء البطن والجذع",
  cardio: "إحماء الكارديو",
};

export const COOLDOWN_TYPE_LABELS: Record<string, string> = {
  full_body: "تهدئة الجسم بالكامل",
  upper_body: "تهدئة الجزء العلوي",
  lower_body: "تهدئة الجزء السفلي",
  core_back: "تهدئة الظهر والجذع",
  cardio: "تهدئة الكارديو",
};

export const DEFAULT_SET_REST_SECONDS = 45;
export const DEFAULT_EXERCISE_REST_SECONDS = 30;
export const DEFAULT_WARMUP_SECONDS = 300;
