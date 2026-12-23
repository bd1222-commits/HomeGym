import {
  TrainingHubClient,
  type TrainingStatsPayload,
} from "@/components/admin/TrainingHubClient";
import { requireAdminServer } from "@/lib/admin/auth";
import { fetchAllProgramDayExercises } from "@/lib/training/admin-queries";
import {
  mergeWorkoutCoverOverrides,
  WORKOUT_COVER_APP_SETTING_KEY,
} from "@/lib/training/covers";
import { batchSignTrainingVideos } from "@/lib/training/storage";
import type {
  CooldownRoutine,
  CooldownRoutineExercise,
  Exercise,
  ExerciseAlternativeRow,
  Program,
  ProgramDay,
  ProgramDayExercise,
  TrainingSettings,
  WarmupRoutine,
  WarmupRoutineExercise,
  Workout,
  WorkoutExerciseConfig,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminTrainingPage() {
  const { supabase } = await requireAdminServer([
    "super_admin",
    "content_manager",
  ]);

  const [
    { data: statsData },
    { data: exRows },
    { data: progRows },
    { data: dayRows },
    programDayExercises,
    { data: workoutRows },
    { data: weRows },
    { data: warmupRows },
    { data: warmupItemRows },
    { data: cooldownRows },
    { data: cooldownItemRows },
    { data: altRows },
    { data: settingsRow },
    { data: coverSettingsRow },
  ] = await Promise.all([
    supabase.rpc("admin_get_training_stats"),
    supabase
      .from("exercises")
      .select("*")
      .order("order_index", { ascending: true }),
    supabase
      .from("programs")
      .select("*")
      .order("track", { ascending: true })
      .order("session_minutes", { ascending: true }),
    supabase
      .from("program_days")
      .select("*")
      .order("day_number", { ascending: true }),
    fetchAllProgramDayExercises(supabase),
    supabase
      .from("workouts")
      .select("*")
      .order("track", { ascending: true })
      .order("day_number", { ascending: true }),
    supabase
      .from("workout_exercises")
      .select("*")
      .order("order_index", { ascending: true }),
    supabase
      .from("warmup_routines")
      .select("*")
      .order("warmup_type", { ascending: true }),
    supabase
      .from("warmup_routine_exercises")
      .select("*")
      .order("order_index", { ascending: true }),
    supabase
      .from("cooldown_routines")
      .select("*")
      .order("cooldown_type", { ascending: true }),
    supabase
      .from("cooldown_routine_exercises")
      .select("*")
      .order("order_index", { ascending: true }),
    supabase
      .from("exercise_alternatives")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("training_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle(),
    supabase
      .from("app_settings")
      .select("value")
      .eq("key", WORKOUT_COVER_APP_SETTING_KEY)
      .maybeSingle(),
  ]);

  const exercises = (exRows ?? []) as Exercise[];
  const signedMap = await batchSignTrainingVideos(
    supabase,
    exercises.map((e) => e.video_storage_path)
  );

  const nonArchived = exercises.filter((e) => e.status !== "archived");
  const stats: TrainingStatsPayload = (statsData as TrainingStatsPayload | null) ?? {
    total_exercises: nonArchived.length,
    basic_exercises_count: nonArchived.filter(
      (e) => e.category !== "warmup" && e.category !== "cooldown"
    ).length,
    exercises_with_video: nonArchived.filter(
      (e) => Boolean(e.video_url || e.media_url || e.video_storage_path)
    ).length,
    exercises_without_video: nonArchived.filter(
      (e) => !e.video_url && !e.media_url && !e.video_storage_path
    ).length,
    approved_videos: nonArchived.filter((e) => e.video_status === "approved")
      .length,
    total_plans: (progRows ?? []).length,
    published_program_days: (dayRows ?? []).length,
    warmup_exercises_count: nonArchived.filter((e) => e.category === "warmup")
      .length,
    cooldown_exercises_count: nonArchived.filter((e) => e.category === "cooldown")
      .length,
    archived_exercises_count: exercises.filter((e) => e.status === "archived")
      .length,
    alternatives_count: (altRows ?? []).length,
  };

  return (
    <TrainingHubClient
      stats={stats}
      initialExercises={exercises}
      initialSignedVideos={Object.fromEntries(signedMap)}
      initialPrograms={(progRows ?? []) as Program[]}
      initialProgramDays={(dayRows ?? []) as ProgramDay[]}
      initialProgramDayExercises={programDayExercises as ProgramDayExercise[]}
      initialWorkouts={(workoutRows ?? []) as Workout[]}
      initialWorkoutExercises={(weRows ?? []) as WorkoutExerciseConfig[]}
      initialWarmups={(warmupRows ?? []) as WarmupRoutine[]}
      initialWarmupItems={(warmupItemRows ?? []) as WarmupRoutineExercise[]}
      initialCooldowns={(cooldownRows ?? []) as CooldownRoutine[]}
      initialCooldownItems={
        (cooldownItemRows ?? []) as CooldownRoutineExercise[]
      }
      initialAlternatives={(altRows ?? []) as ExerciseAlternativeRow[]}
      initialSettings={(settingsRow as TrainingSettings | null) ?? null}
      initialWorkoutCovers={mergeWorkoutCoverOverrides(
        coverSettingsRow?.value
      )}
    />
  );
}
