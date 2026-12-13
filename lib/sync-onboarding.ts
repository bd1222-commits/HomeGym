import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clearOnboardingFromStorage,
  readOnboardingFromStorage,
} from "@/lib/onboarding";

/**
 * Reads any pending onboarding quiz answers from localStorage and persists them
 * to the authenticated user's profile row, then clears localStorage.
 */
export async function syncPendingOnboardingToProfile(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const answers = readOnboardingFromStorage();
  if (!answers) return false;

  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: answers.display_name,
      track: answers.track,
      level: answers.level,
      daily_minutes: answers.daily_minutes,
      weekly_days: answers.weekly_days,
      safety_tags: answers.safety_tags,
      onboarding_completed: true,
    })
    .eq("id", userId);

  if (error) {
    return false;
  }

  clearOnboardingFromStorage();
  return true;
}
