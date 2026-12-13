import { ProgramsManagerClient } from "@/components/admin/ProgramsManagerClient";
import { requireAdminServer } from "@/lib/admin/auth";
import type { Program, ProgramDay, Workout } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminProgramsPage() {
  const { supabase } = await requireAdminServer([
    "super_admin",
    "content_manager",
  ]);

  const [{ data: progRows }, { data: dayRows }, { data: workoutRows }, { data: enrollRows }] =
    await Promise.all([
      supabase
        .from("programs")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("program_days")
        .select("*")
        .order("day_number", { ascending: true }),
      supabase
        .from("workouts")
        .select("*")
        .order("track", { ascending: true })
        .order("day_number", { ascending: true }),
      supabase.from("user_programs").select("program_id"),
    ]);

  const enrollmentCounts: Record<string, number> = {};
  for (const row of enrollRows ?? []) {
    enrollmentCounts[row.program_id] =
      (enrollmentCounts[row.program_id] ?? 0) + 1;
  }

  return (
    <ProgramsManagerClient
      initialPrograms={(progRows ?? []) as Program[]}
      initialDays={(dayRows ?? []) as ProgramDay[]}
      workouts={(workoutRows ?? []) as Workout[]}
      enrollmentCounts={enrollmentCounts}
    />
  );
}
