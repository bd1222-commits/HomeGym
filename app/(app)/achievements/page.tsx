import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  AchievementsClient,
  type MergedAchievement,
} from "@/components/AchievementsClient";
import { SubscriptionPaywall } from "@/components/SubscriptionPaywall";
import { getServerSubscriptionAccess } from "@/lib/subscriptions-server";
import { createClient } from "@/lib/supabase/server";
import type { Achievement, UserAchievement } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الإنجازات والشارات | HomeGym",
  description: "استعرض إنجازاتك المكتسبة وشارات التحدي في HomeGym.",
};

export default async function AchievementsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const { access, displayName } = await getServerSubscriptionAccess(
    supabase,
    user.id
  );
  if (access.isLocked) {
    return (
      <SubscriptionPaywall
        userId={user.id}
        userEmail={user.email ?? null}
        userName={displayName}
      />
    );
  }

  // Sync any newly eligible achievements strictly server-side before displaying
  await supabase.rpc("sync_my_achievements");

  const [{ data: allRows }, { data: userRows }] = await Promise.all([
    supabase
      .from("achievements")
      .select("*")
      .eq("is_active", true)
      .order("xp_reward", { ascending: true }),
    supabase
      .from("user_achievements")
      .select("achievement_id, earned_at")
      .eq("user_id", user.id),
  ]);

  const earnedMap = new Map<string, string>();
  for (const row of (userRows ?? []) as Array<
    Pick<UserAchievement, "achievement_id" | "earned_at">
  >) {
    earnedMap.set(row.achievement_id, row.earned_at);
  }

  const merged: MergedAchievement[] = ((allRows ?? []) as Achievement[]).map(
    (ach) => ({
      achievement: ach,
      earnedAt: earnedMap.get(ach.id) ?? null,
    })
  );

  return <AchievementsClient items={merged} />;
}
