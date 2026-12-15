import type { FitnessLevel, SafetyTag, Track } from "@/types/database";

export const ONBOARDING_STORAGE_KEY = "homegym_onboarding_v1";

export type ActivityLevelId =
  | "sedentary"
  | "lightly_active"
  | "active_3x"
  | "very_active";

export type PhysicalConcernId = "none" | "low_impact" | "no_jumping";

export interface OnboardingAnswers {
  track: Track;
  level: FitnessLevel;
  daily_minutes: number;
  safety_tags: SafetyTag[];
  weekly_days: number;
  display_name?: string;
  activity_level?: ActivityLevelId;
  height_cm?: number;
  weight_kg?: number;
  target_weight_kg?: number;
  physical_concern?: PhysicalConcernId;
  reminder_time?: string | null;
  fat_loss_quiz_completed?: boolean;
  completed_at: string;
}

export const FAT_LOSS_ONBOARDING_DONE_KEY = "homegym_fat_loss_quiz_done_v1";

export const TRACK_LABELS: Record<Track, string> = {
  muscle: "الجسم بالكامل وبناء العضلات بدون معدات",
  fat_loss: "التخسيس وحرق الدهون",
};

export const TRACK_SHORT_LABELS: Record<Track, string> = {
  muscle: "الجسم بالكامل",
  fat_loss: "التخسيس",
};

export const LEVEL_LABELS: Record<FitnessLevel, string> = {
  beginner: "مبتدئ",
  intermediate: "متوسط",
  advanced: "متقدم",
};

export const SAFETY_TAG_LABELS: Record<SafetyTag, string> = {
  no_jumping: "تمارين صامتة بدون قفز",
  knee_friendly: "حماية الركبة",
  back_friendly: "حماية أسفل الظهر",
  wrist_friendly: "حماية المعصم",
};

export function formatDailyMinutes(minutes: number | null | undefined): string {
  if (!minutes) return "20 دقيقة";
  return `${minutes} ${minutes <= 10 ? "دقائق" : "دقيقة"}`;
}

export function formatWeeklyDays(days: number | null | undefined): string {
  if (!days) return "4 أيام";
  if (days >= 5) return "5–6 أيام";
  return `${days} أيام`;
}

const VALID_TRACKS = new Set<Track>(["muscle", "fat_loss"]);
const VALID_LEVELS = new Set<FitnessLevel>(["beginner", "intermediate", "advanced"]);
const VALID_SAFETY_TAGS = new Set<SafetyTag>([
  "no_jumping",
  "knee_friendly",
  "back_friendly",
  "wrist_friendly",
]);

export function parseOnboardingAnswers(raw: string | null): OnboardingAnswers | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OnboardingAnswers>;
    if (!parsed || typeof parsed !== "object") return null;

    if (!parsed.track || !VALID_TRACKS.has(parsed.track)) return null;
    if (!parsed.level || !VALID_LEVELS.has(parsed.level)) return null;

    const dailyMinutes = Number(parsed.daily_minutes);
    const weeklyDays = Number(parsed.weekly_days ?? 4);
    if (!Number.isFinite(dailyMinutes) || dailyMinutes <= 0) return null;
    if (!Number.isFinite(weeklyDays) || weeklyDays < 1 || weeklyDays > 7) return null;

    const displayName =
      typeof parsed.display_name === "string" && parsed.display_name.trim()
        ? parsed.display_name.trim()
        : "بطل HomeGym";

    const safetyTags = Array.isArray(parsed.safety_tags)
      ? parsed.safety_tags.filter((tag): tag is SafetyTag =>
          VALID_SAFETY_TAGS.has(tag as SafetyTag)
        )
      : [];

    return {
      track: parsed.track,
      level: parsed.level,
      daily_minutes: dailyMinutes,
      weekly_days: weeklyDays,
      safety_tags: safetyTags,
      display_name: displayName.slice(0, 40),
      activity_level: parsed.activity_level,
      height_cm:
        typeof parsed.height_cm === "number" ? parsed.height_cm : undefined,
      weight_kg:
        typeof parsed.weight_kg === "number" ? parsed.weight_kg : undefined,
      target_weight_kg:
        typeof parsed.target_weight_kg === "number"
          ? parsed.target_weight_kg
          : undefined,
      physical_concern: parsed.physical_concern,
      reminder_time:
        parsed.reminder_time === null || typeof parsed.reminder_time === "string"
          ? parsed.reminder_time
          : undefined,
      fat_loss_quiz_completed: Boolean(parsed.fat_loss_quiz_completed),
      completed_at:
        typeof parsed.completed_at === "string"
          ? parsed.completed_at
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function markFatLossQuizDoneInStorage(answers?: Partial<OnboardingAnswers>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      FAT_LOSS_ONBOARDING_DONE_KEY,
      JSON.stringify({
        done: true,
        physical_concern: answers?.physical_concern ?? "none",
        height_cm: answers?.height_cm,
        weight_kg: answers?.weight_kg,
        target_weight_kg: answers?.target_weight_kg,
        activity_level: answers?.activity_level,
        reminder_time: answers?.reminder_time ?? null,
        updated_at: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage failures
  }
}

export function readFatLossQuizStatusFromStorage(): {
  done: boolean;
  physical_concern?: PhysicalConcernId;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(FAT_LOSS_ONBOARDING_DONE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      done?: boolean;
      physical_concern?: PhysicalConcernId;
    };
    if (!parsed || typeof parsed !== "object") return null;
    return {
      done: Boolean(parsed.done),
      physical_concern: parsed.physical_concern,
    };
  } catch {
    return null;
  }
}

export function readOnboardingFromStorage(): OnboardingAnswers | null {
  if (typeof window === "undefined") return null;
  try {
    return parseOnboardingAnswers(window.localStorage.getItem(ONBOARDING_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveOnboardingToStorage(answers: OnboardingAnswers): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(answers));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function clearOnboardingFromStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}
