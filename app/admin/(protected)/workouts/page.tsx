import {
  WorkoutsExercisesManagerClient,
  type ProgramExerciseLink,
} from "@/components/admin/WorkoutsExercisesManagerClient";
import { requireAdminServer } from "@/lib/admin/auth";
import type { Exercise, Program, Workout } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminWorkoutsPage() {
  const { supabase } = await requireAdminServer([
    "super_admin",
    "content_manager",
  ]);

  const [{ data: workoutRows }, { data: exerciseRows }, { data: progRows }, { data: linkRows }] =
    await Promise.all([
      supabase
        .from("workouts")
        .select("*")
        .order("track", { ascending: true })
        .order("day_number", { ascending: true }),
      supabase
        .from("exercises")
        .select("*")
        .order("order_index", { ascending: true }),
      supabase
        .from("programs")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("program_exercises").select("*"),
    ]);

  return (
    <WorkoutsExercisesManagerClient
      initialWorkouts={(workoutRows ?? []) as Workout[]}
      initialExercises={(exerciseRows ?? []) as Exercise[]}
      programs={(progRows ?? []) as Program[]}
      initialLinks={(linkRows ?? []) as ProgramExerciseLink[]}
    />
  );
}
