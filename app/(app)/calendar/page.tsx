import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  WorkoutCalendarClient,
  type CalendarWorkoutLog,
} from "@/components/WorkoutCalendarClient";
import { SubscriptionPaywall } from "@/components/SubscriptionPaywall";
import { getServerSubscriptionAccess } from "@/lib/subscriptions-server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "التقويم التدريبي | HomeGym",
  description: "متابعة الأيام المكتملة وأيام الراحة والتقدم الشهري.",
};

export default async function CalendarPage() {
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

  const [{ data: logRows }, { data: profileRow }] = await Promise.all([
    supabase
      .from("workout_logs")
      .select("id, workout_id, duration_minutes, xp_earned, completed_at, workouts(title)")
      .eq("user_id", user.id)
      .order("completed_at", { ascending: false })
      .limit(200),
    supabase
      .from("profiles")
      .select("active_program_id")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  let restDayNumbers: number[] = [];
  let programStartDate: string | null = null;

  if (profileRow?.active_program_id) {
    const [{ data: restDays }, { data: enrollment }] = await Promise.all([
      supabase
        .from("program_days")
        .select("day_number")
        .eq("program_id", profileRow.active_program_id)
        .eq("is_rest_day", true),
      supabase
        .from("user_programs")
        .select("started_at")
        .eq("user_id", user.id)
        .eq("program_id", profileRow.active_program_id)
        .maybeSingle(),
    ]);
    restDayNumbers = (restDays ?? []).map((r) => r.day_number);
    programStartDate = enrollment?.started_at ?? null;
  }

  const logs: CalendarWorkoutLog[] = (logRows ?? []).map((row) => {
    const joined = (
      row as { workouts?: { title?: string } | Array<{ title?: string }> | null }
    ).workouts;
    const title = Array.isArray(joined)
      ? (joined[0]?.title ?? null)
      : (joined?.title ?? null);
    return {
      id: row.id as string,
      workout_id: row.workout_id as string,
      workout_title: title,
      duration_minutes: Number(row.duration_minutes),
      xp_earned: Number(row.xp_earned),
      completed_at: row.completed_at as string,
    };
  });

  return (
    <WorkoutCalendarClient
      logs={logs}
      restDayNumbers={restDayNumbers}
      programStartDate={programStartDate}
    />
  );
}
