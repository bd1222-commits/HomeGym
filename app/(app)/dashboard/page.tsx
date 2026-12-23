import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/BrandLogo";
import { DashboardView } from "@/components/DashboardView";
import { getPublishedCmsSettings } from "@/lib/cms";
import { getSubscriptionAccessState } from "@/lib/subscriptions";
import { createClient } from "@/lib/supabase/server";
import {
  getWorkoutCoverKey,
  mergeWorkoutCoverOverrides,
  normalizeSafeImageUrl,
  WORKOUT_COVER_APP_SETTING_KEY,
  type WorkoutCoverKey,
} from "@/lib/training/workoutCovers";
import type {
  Profile,
  Program,
  ProgramDay,
  UserProgram,
  Workout,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تمرينك اليوم | لوحة التمرين",
  description:
    "تابع جلستك التدريبية، واستعرض تمارينك، وراقب تقدمك نحو هدفك في HomeGym.",
};

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/auth");
  }

  const [
    { data: profileData },
    { data: workoutsData },
    cms,
    { data: liveCoverRow },
    { data: programThumbRows },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase
      .from("workouts")
      .select("*")
      .order("day_number", { ascending: true }),
    getPublishedCmsSettings(),
    supabase
      .from("app_settings")
      .select("value")
      .eq("key", WORKOUT_COVER_APP_SETTING_KEY)
      .maybeSingle(),
    supabase
      .from("programs")
      .select(
        "id, slug, goal, track, level, title, title_ar, duration_days, session_minutes, thumbnail_url, is_published"
      )
      .eq("is_published", true),
  ]);

  const liveWorkoutCovers = liveCoverRow?.value
    ? mergeWorkoutCoverOverrides(liveCoverRow.value)
    : cms.workoutCovers;

  const publishedPrograms = (programThumbRows ?? []) as Array<
    Pick<
      Program,
      | "id"
      | "slug"
      | "goal"
      | "track"
      | "level"
      | "title"
      | "title_ar"
      | "duration_days"
      | "session_minutes"
      | "thumbnail_url"
      | "is_published"
    >
  >;

  const programThumbnails: Partial<Record<WorkoutCoverKey, string>> = {};
  const programById = new Map<string, (typeof publishedPrograms)[number]>();
  for (const row of publishedPrograms) {
    programById.set(row.id, row);
    const safeUrl = normalizeSafeImageUrl(row.thumbnail_url);
    if (safeUrl) {
      programThumbnails[getWorkoutCoverKey(row.track, row.level)] = safeUrl;
    }
  }

  const profile: Profile = (profileData as Profile | null) ?? {
    id: user.id,
    display_name: null,
    track: "muscle",
    level: "beginner",
    daily_minutes: 15,
    weekly_days: 4,
    safety_tags: [],
    current_day: 1,
    current_streak: 0,
    longest_streak: 0,
    last_workout_date: null,
    total_minutes: 0,
    total_workouts: 0,
    xp: 0,
    is_pro: false,
    is_admin: false,
    onboarding_completed: false,
    created_at: new Date().toISOString(),
  };

  const fallbackDisplayName =
    (typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name.trim()
      : "") ||
    user.email?.split("@")[0] ||
    "بطل HomeGym";

  let activeProgram: Program | null = null;
  let activeEnrollment: UserProgram | null = null;
  let activeProgramDays: ProgramDay[] = [];

  const publishedProgramIds = publishedPrograms.map((p) => p.id);
  const currentUserDay = Math.max(1, profile.current_day ?? 1);

  const [activeEnrollResult, allDaysResult] = await Promise.all([
    profile.active_program_id
      ? Promise.all([
          supabase
            .from("programs")
            .select("*")
            .eq("id", profile.active_program_id)
            .maybeSingle(),
          supabase
            .from("user_programs")
            .select("*")
            .eq("user_id", user.id)
            .eq("program_id", profile.active_program_id)
            .maybeSingle(),
          supabase
            .from("program_days")
            .select("*")
            .eq("program_id", profile.active_program_id)
            .order("day_number", { ascending: true }),
        ])
      : Promise.resolve([
          { data: null },
          { data: null },
          { data: [] },
        ] as const),
    publishedProgramIds.length > 0
      ? supabase
          .from("program_days")
          .select("*")
          .in("program_id", publishedProgramIds)
          .order("day_number", { ascending: true })
      : Promise.resolve({ data: [] }),
  ]);

  if (profile.active_program_id) {
    activeProgram = (activeEnrollResult[0].data as Program | null) ?? null;
    activeEnrollment = (activeEnrollResult[1].data as UserProgram | null) ?? null;
    activeProgramDays = (activeEnrollResult[2].data ?? []) as ProgramDay[];
  }

  const allProgramDays = (allDaysResult.data ?? []) as ProgramDay[];
  const programDaysByTrackLevel: Record<string, ProgramDay[]> = {};
  const todayProgramDayIds: string[] = [];
  const effectiveEnrollmentDay = activeEnrollment?.current_day ?? currentUserDay;

  for (const dayRow of allProgramDays) {
    const prog = programById.get(dayRow.program_id);
    if (!prog) continue;
    const key = getWorkoutCoverKey(prog.track, prog.level);
    if (!programDaysByTrackLevel[key]) {
      programDaysByTrackLevel[key] = [];
    }
    programDaysByTrackLevel[key].push(dayRow);
    if (
      dayRow.day_number === currentUserDay ||
      dayRow.day_number === effectiveEnrollmentDay
    ) {
      todayProgramDayIds.push(dayRow.id);
    }
  }

  const dayExerciseCountByProgramDayId: Record<string, number> = {};
  if (todayProgramDayIds.length > 0) {
    const { data: dayExerciseRows } = await supabase
      .from("program_day_exercises")
      .select("program_day_id")
      .in("program_day_id", todayProgramDayIds);

    for (const row of (dayExerciseRows ?? []) as Array<{
      program_day_id: string;
    }>) {
      dayExerciseCountByProgramDayId[row.program_day_id] =
        (dayExerciseCountByProgramDayId[row.program_day_id] ?? 0) + 1;
    }
  }

  const showAdminPortalButton =
    (user.email ?? "").trim().toLowerCase() === "bdallhdkyk22@gmail.com";
  const accessState = getSubscriptionAccessState(profile);

  return (
    <DashboardView
      profile={profile}
      accessState={accessState}
      fallbackDisplayName={fallbackDisplayName}
      workouts={(workoutsData ?? []) as Workout[]}
      activeProgram={activeProgram}
      activeEnrollment={activeEnrollment}
      activeProgramDays={activeProgramDays}
      programDaysByTrackLevel={programDaysByTrackLevel}
      dayExerciseCountByProgramDayId={dayExerciseCountByProgramDayId}
      announcementBanner={cms.announcementBanner}
      welcomeMessage={cms.welcomeMessage}
      workoutCovers={liveWorkoutCovers}
      programThumbnails={programThumbnails}
      showAdminPortalButton={showAdminPortalButton}
    />
  );
}
