import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProgramsBrowserClient } from "@/components/ProgramsBrowserClient";
import { SubscriptionPaywall } from "@/components/SubscriptionPaywall";
import { getSubscriptionAccessState } from "@/lib/subscriptions";
import { createClient } from "@/lib/supabase/server";
import { normalizeTrainingDuration } from "@/lib/training/constants";
import type { Program, ProgramDay, UserProgram } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "البرامج التدريبية | HomeGym",
  description: "تصفح واشترك في البرامج التدريبية المنزلية وتابع تقدمك.",
};

export default async function ProgramsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const [{ data: progRows }, { data: dayRows }, { data: enrollRows }, { data: profileRow }] =
    await Promise.all([
      supabase
        .from("programs")
        .select("*")
        .eq("is_published", true)
        .order("created_at", { ascending: false }),
      supabase
        .from("program_days")
        .select("*")
        .order("day_number", { ascending: true }),
      supabase
        .from("user_programs")
        .select("*")
        .eq("user_id", user.id)
        .order("last_activity_at", { ascending: false }),
      supabase
        .from("profiles")
        .select(
          "display_name, is_pro, pro_expires_at, pro_plan, trial_started_at, created_at, free_messages_used, active_program_id, selected_duration_minutes, level"
        )
        .eq("id", user.id)
        .maybeSingle(),
    ]);

  const accessState = getSubscriptionAccessState(profileRow);
  if (accessState.isLocked) {
    return (
      <SubscriptionPaywall
        userId={user.id}
        userEmail={user.email ?? null}
        userName={profileRow?.display_name ?? null}
        title={
          accessState.status === "pro_expired"
            ? "انتهى اشتراك HomeGym PRO"
            : "انتهت فترة التجربة المجانية (24 ساعة)"
        }
        description="انتهت مدة التجربة المجانية ليوم واحد. اشترك في إحدى باقات Pro لفتح جميع خطط الـ 30 يوماً وتصفح البرامج."
      />
    );
  }

  const rawDur = profileRow?.selected_duration_minutes;
  const initialDuration = normalizeTrainingDuration(rawDur, profileRow?.level);
  const programs = ((progRows ?? []) as Program[]).sort((a, b) => {
    const trackOrder = (t: string) => (t === "fat_loss" ? 0 : 1);
    const levelOrder = (l: string) =>
      l === "beginner" ? 0 : l === "intermediate" ? 1 : 2;
    const tDiff = trackOrder(a.track) - trackOrder(b.track);
    if (tDiff !== 0) return tDiff;
    return levelOrder(a.level) - levelOrder(b.level);
  });

  return (
    <ProgramsBrowserClient
      userId={user.id}
      programs={programs}
      days={(dayRows ?? []) as ProgramDay[]}
      initialEnrollments={(enrollRows ?? []) as UserProgram[]}
      activeProgramId={profileRow?.active_program_id ?? null}
      initialDuration={initialDuration}
      isPro={accessState.hasActivePro}
      isTrialActive={!accessState.isLocked && !accessState.hasActivePro}
    />
  );
}
