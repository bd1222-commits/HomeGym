import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  ChallengesClient,
  type EnrichedChallengeItem,
} from "@/components/ChallengesClient";
import { SubscriptionPaywall } from "@/components/SubscriptionPaywall";
import { getSubscriptionAccessState } from "@/lib/subscriptions";
import { createClient } from "@/lib/supabase/server";
import type { Challenge, UserChallenge } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "التحديات الشهرية | HomeGym",
  description: "شارك في التحديات الشهرية واحصل على نقاط XP بعد إتمام الشروط.",
};

function buildSevenDaysAgoMs(): number {
  return Date.now() - 7 * 24 * 60 * 60 * 1000;
}

export default async function ChallengesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const [
    { data: profileRow },
    { data: challengeRows },
    { data: ucRows },
    { data: logRows },
    { data: completedProgRows },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "display_name, is_pro, pro_expires_at, pro_plan, trial_started_at, created_at, free_messages_used, current_streak, longest_streak"
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("challenges")
      .select("*")
      .eq("is_published", true)
      .order("ends_at", { ascending: true }),
    supabase
      .from("user_challenges")
      .select("*")
      .order("progress_value", { ascending: false }),
    supabase
      .from("workout_logs")
      .select("completed_at")
      .eq("user_id", user.id)
      .limit(500),
    supabase
      .from("user_programs")
      .select("completed_at")
      .eq("user_id", user.id)
      .eq("status", "completed"),
  ]);

  const challenges = (challengeRows ?? []) as Challenge[];
  const allUc = (ucRows ?? []) as UserChallenge[];
  const logs = (logRows ?? []) as Array<{ completed_at: string }>;
  const completedPrograms = (completedProgRows ?? []) as Array<{
    completed_at: string | null;
  }>;

  const accessState = getSubscriptionAccessState(profileRow);
  if (accessState.isLocked) {
    return (
      <SubscriptionPaywall
        userId={user.id}
        userEmail={user.email ?? null}
        userName={profileRow?.display_name ?? null}
      />
    );
  }

  const isPro = accessState.hasActivePro;
  const maxStreak = Math.max(
    profileRow?.current_streak ?? 0,
    profileRow?.longest_streak ?? 0
  );

  const sevenDaysAgoMs = buildSevenDaysAgoMs();

  const items: EnrichedChallengeItem[] = challenges.map((c) => {
    const participants = allUc.filter((u) => u.challenge_id === c.id);
    const mine = participants.find((u) => u.user_id === user.id) ?? null;

    let progress = 0;
    if (c.challenge_type === "workouts_count") {
      progress = logs.filter(
        (l) => l.completed_at >= c.starts_at && l.completed_at <= c.ends_at
      ).length;
    } else if (c.challenge_type === "streak_days") {
      progress = maxStreak;
    } else if (c.challenge_type === "weekly_consistency") {
      const windowStart = new Date(
        Math.max(new Date(c.starts_at).getTime(), sevenDaysAgoMs)
      ).toISOString();
      progress = new Set(
        logs
          .filter(
            (l) => l.completed_at >= windowStart && l.completed_at <= c.ends_at
          )
          .map((l) => l.completed_at.slice(0, 10))
      ).size;
    } else if (c.challenge_type === "program_completion") {
      progress = completedPrograms.filter(
        (p) =>
          p.completed_at &&
          p.completed_at >= c.starts_at &&
          p.completed_at <= c.ends_at
      ).length;
    }

    const sortedIdx = participants.findIndex((u) => u.user_id === user.id);

    return {
      challenge: c,
      joined: Boolean(mine),
      rewardClaimed: Boolean(mine?.reward_claimed),
      serverProgress: progress,
      participantsCount: participants.length,
      userRank: sortedIdx >= 0 ? sortedIdx + 1 : null,
    };
  });

  return (
    <ChallengesClient
      userId={user.id}
      isPro={isPro}
      initialItems={items}
    />
  );
}
