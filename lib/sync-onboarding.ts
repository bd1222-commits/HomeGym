import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clearOnboardingFromStorage,
  markFatLossQuizDoneInStorage,
  readOnboardingFromStorage,
  type OnboardingAnswers,
} from "@/lib/onboarding";
import { getDurationForLevel } from "@/lib/training/constants";

/**
 * Persists onboarding answers safely to `profiles` (falling back gracefully if
 * extended columns do not exist yet in Supabase) and links the matching published program.
 */
export async function saveOnboardingAnswersToProfile(
  supabase: SupabaseClient,
  userId: string,
  answers: OnboardingAnswers
): Promise<{ savedCore: boolean }> {
  const durationMinutes = getDurationForLevel(answers.level);

  const { data: matchedProgram } = await supabase
    .from("programs")
    .select("id")
    .eq("track", answers.track)
    .eq("level", answers.level)
    .eq("is_published", true)
    .limit(1)
    .maybeSingle();

  const corePayload: Record<string, unknown> = {
    track: answers.track,
    level: answers.level,
    daily_minutes: durationMinutes,
    selected_duration_minutes: durationMinutes,
    weekly_days: answers.weekly_days,
    safety_tags: answers.safety_tags,
    onboarding_completed: true,
  };

  if (
    answers.display_name &&
    answers.display_name.trim() &&
    answers.display_name.trim() !== "بطل HomeGym"
  ) {
    corePayload.display_name = answers.display_name.trim().slice(0, 40);
  }
  if (matchedProgram?.id) {
    corePayload.active_program_id = matchedProgram.id;
  }

  const { error: coreErr } = await supabase
    .from("profiles")
    .update(corePayload)
    .eq("id", userId);

  if (coreErr) {
    return { savedCore: false };
  }

  // Best-effort save for extended fat-loss quiz metadata columns (ignore if columns don't exist yet)
  const extendedPayload: Record<string, unknown> = {};
  if (answers.activity_level) extendedPayload.activity_level = answers.activity_level;
  if (typeof answers.height_cm === "number") extendedPayload.height_cm = answers.height_cm;
  if (typeof answers.weight_kg === "number") extendedPayload.weight_kg = answers.weight_kg;
  if (typeof answers.target_weight_kg === "number") {
    extendedPayload.target_weight_kg = answers.target_weight_kg;
  }
  if (answers.physical_concern) {
    extendedPayload.physical_concern = answers.physical_concern;
  }
  if (answers.reminder_time !== undefined) {
    extendedPayload.reminder_time = answers.reminder_time;
  }

  if (Object.keys(extendedPayload).length > 0) {
    await supabase.from("profiles").update(extendedPayload).eq("id", userId);
  }

  if (answers.track === "fat_loss" || answers.fat_loss_quiz_completed) {
    markFatLossQuizDoneInStorage(answers);
  }

  return { savedCore: true };
}

/**
 * Reads any pending onboarding quiz answers from localStorage and persists them
 * to the authenticated user's profile row, then clears pending storage.
 */
export async function syncPendingOnboardingToProfile(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const answers = readOnboardingFromStorage();
  if (!answers) return false;

  const { savedCore } = await saveOnboardingAnswersToProfile(
    supabase,
    userId,
    answers
  );
  if (!savedCore) return false;

  clearOnboardingFromStorage();
  return true;
}
