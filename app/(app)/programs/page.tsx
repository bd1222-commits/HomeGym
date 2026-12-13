import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProgramsBrowserClient } from "@/components/ProgramsBrowserClient";
import { createClient } from "@/lib/supabase/server";
import type { Program, ProgramDay, TrainingDuration, UserProgram } from "@/types/database";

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
        .select("is_pro, active_program_id, selected_duration_minutes")
        .eq("id", user.id)
        .maybeSingle(),
    ]);

  const rawDur = profileRow?.selected_duration_minutes;
  const initialDuration: TrainingDuration =
    rawDur === 30 ? 30 : rawDur === 45 ? 45 : 15;

  return (
    <ProgramsBrowserClient
      userId={user.id}
      programs={(progRows ?? []) as Program[]}
      days={(dayRows ?? []) as ProgramDay[]}
      initialEnrollments={(enrollRows ?? []) as UserProgram[]}
      activeProgramId={profileRow?.active_program_id ?? null}
      initialDuration={initialDuration}
      isPro={Boolean(profileRow?.is_pro)}
    />
  );
}
