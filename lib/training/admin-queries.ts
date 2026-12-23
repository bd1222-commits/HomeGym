import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProgramDayExercise } from "@/types/database";

/**
 * Fetches all rows from `program_day_exercises` without hitting PostgREST's
 * 1,000-row single-query limit by issuing parallel `.range()` slices.
 */
export async function fetchAllProgramDayExercises(
  supabase: SupabaseClient
): Promise<ProgramDayExercise[]> {
  const ranges: Array<[number, number]> = [
    [0, 999],
    [1000, 1999],
    [2000, 2999],
    [3000, 3999],
    [4000, 4999],
  ];

  const results = await Promise.all(
    ranges.map(([from, to]) =>
      supabase
        .from("program_day_exercises")
        .select("*")
        .order("program_day_id", { ascending: true })
        .order("section", { ascending: true })
        .order("order_index", { ascending: true })
        .range(from, to)
    )
  );

  const all: ProgramDayExercise[] = [];
  for (const res of results) {
    if (res.data && res.data.length > 0) {
      all.push(...(res.data as ProgramDayExercise[]));
    }
  }
  return all;
}
