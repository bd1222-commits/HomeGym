import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getSubscriptionAccessState,
  type SubscriptionAccessState,
} from "@/lib/subscriptions";

export async function getServerSubscriptionAccess(
  supabase: SupabaseClient,
  userId: string
): Promise<{
  access: SubscriptionAccessState;
  displayName: string | null;
}> {
  const { data } = await supabase
    .from("profiles")
    .select(
      "display_name, is_pro, pro_expires_at, pro_plan, trial_started_at, created_at, free_messages_used"
    )
    .eq("id", userId)
    .maybeSingle();

  return {
    access: getSubscriptionAccessState(data),
    displayName: data?.display_name ?? null,
  };
}
