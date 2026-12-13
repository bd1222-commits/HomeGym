import { ChallengesManagerClient } from "@/components/admin/ChallengesManagerClient";
import { requireAdminServer } from "@/lib/admin/auth";
import type { Challenge } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminChallengesPage() {
  const { supabase } = await requireAdminServer([
    "super_admin",
    "content_manager",
  ]);

  const [{ data: challengeRows }, { data: ucRows }] = await Promise.all([
    supabase
      .from("challenges")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase.from("user_challenges").select("challenge_id"),
  ]);

  const participantCounts: Record<string, number> = {};
  for (const row of ucRows ?? []) {
    participantCounts[row.challenge_id] =
      (participantCounts[row.challenge_id] ?? 0) + 1;
  }

  return (
    <ChallengesManagerClient
      initialChallenges={(challengeRows ?? []) as Challenge[]}
      participantCounts={participantCounts}
    />
  );
}
