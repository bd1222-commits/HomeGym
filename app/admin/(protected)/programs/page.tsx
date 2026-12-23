import { ProgramsManagerClient } from "@/components/admin/ProgramsManagerClient";
import { requireAdminServer } from "@/lib/admin/auth";
import { tryCreateAdminServiceClient } from "@/lib/supabase/server";
import { fetchAllProgramDayExercises } from "@/lib/training/admin-queries";
import type {
  Exercise,
  Program,
  ProgramDay,
  ProgramDayExercise,
  Workout,
} from "@/types/database";

export const dynamic = "force-dynamic";

export interface AdminUserProgramProgressRow {
  enrollmentId: string;
  userId: string;
  displayName: string;
  isPro: boolean;
  programId: string;
  programTitle: string;
  programDurationDays: number;
  currentDay: number;
  completedDays: number[];
  status: string;
  lastActivityAt: string;
  achievements: Array<{
    title: string;
    xpReward: number;
    earnedAt: string;
  }>;
}

export default async function AdminProgramsPage() {
  const { supabase } = await requireAdminServer([
    "super_admin",
    "content_manager",
  ]);
  const readClient = tryCreateAdminServiceClient() ?? supabase;

  const [
    { data: progRows },
    { data: dayRows },
    dayExerciseRows,
    { data: exRows },
    { data: workoutRows },
    { data: enrollRows },
    { data: profileRows },
    { data: userAchRows },
    { data: achRows },
  ] = await Promise.all([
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
      .from("exercises")
      .select("*")
      .order("order_index", { ascending: true }),
    supabase
      .from("workouts")
      .select("*")
      .order("track", { ascending: true })
      .order("day_number", { ascending: true }),
    readClient
      .from("user_programs")
      .select("*")
      .order("last_activity_at", { ascending: false }),
    readClient
      .from("profiles")
      .select("id, display_name, is_pro, pro_expires_at, current_day, total_workouts, xp"),
    readClient
      .from("user_achievements")
      .select("user_id, achievement_id, earned_at")
      .order("earned_at", { ascending: false }),
    readClient
      .from("achievements")
      .select("id, title, xp_reward"),
  ]);

  const programs = (progRows ?? []) as Program[];
  const programMap = new Map(programs.map((p) => [p.id, p]));

  const profileMap = new Map<
    string,
    {
      display_name: string | null;
      is_pro: boolean;
      pro_expires_at?: string | null;
    }
  >();
  for (const row of (profileRows ?? []) as Array<{
    id: string;
    display_name: string | null;
    is_pro: boolean;
    pro_expires_at?: string | null;
  }>) {
    profileMap.set(row.id, row);
  }

  const achMap = new Map<string, { title: string; xp_reward: number }>();
  for (const row of (achRows ?? []) as Array<{
    id: string;
    title: string;
    xp_reward: number;
  }>) {
    achMap.set(row.id, row);
  }

  const achievementsByUser = new Map<
    string,
    Array<{ title: string; xpReward: number; earnedAt: string }>
  >();
  for (const row of (userAchRows ?? []) as Array<{
    user_id: string;
    achievement_id: string;
    earned_at: string;
  }>) {
    const ach = achMap.get(row.achievement_id);
    if (!ach) continue;
    const list = achievementsByUser.get(row.user_id) ?? [];
    list.push({
      title: ach.title,
      xpReward: ach.xp_reward,
      earnedAt: row.earned_at,
    });
    achievementsByUser.set(row.user_id, list);
  }

  const enrollmentCounts: Record<string, number> = {};
  const progressRows: AdminUserProgramProgressRow[] = [];

  for (const row of (enrollRows ?? []) as Array<{
    id: string;
    user_id: string;
    program_id: string;
    current_day: number;
    completed_days: number[] | null;
    status: string;
    last_activity_at: string;
  }>) {
    enrollmentCounts[row.program_id] =
      (enrollmentCounts[row.program_id] ?? 0) + 1;

    const prog = programMap.get(row.program_id);
    const prof = profileMap.get(row.user_id);
    const isProActive = Boolean(
      prof?.is_pro &&
        (!prof.pro_expires_at ||
          new Date(prof.pro_expires_at).getTime() > Date.now())
    );

    progressRows.push({
      enrollmentId: row.id,
      userId: row.user_id,
      displayName: prof?.display_name?.trim() || "مستخدم HomeGym",
      isPro: isProActive,
      programId: row.program_id,
      programTitle: prog?.title_ar || prog?.title || "برنامج تدريبي",
      programDurationDays: prog?.duration_days ?? 30,
      currentDay: row.current_day ?? 1,
      completedDays: Array.isArray(row.completed_days) ? row.completed_days : [],
      status: row.status ?? "active",
      lastActivityAt: row.last_activity_at,
      achievements: achievementsByUser.get(row.user_id) ?? [],
    });
  }

  return (
    <ProgramsManagerClient
      initialPrograms={programs}
      initialDays={(dayRows ?? []) as ProgramDay[]}
      initialDayExercises={dayExerciseRows as ProgramDayExercise[]}
      exercises={(exRows ?? []) as Exercise[]}
      workouts={(workoutRows ?? []) as Workout[]}
      enrollmentCounts={enrollmentCounts}
      userProgressRows={progressRows}
    />
  );
}
