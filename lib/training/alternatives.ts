import { cleanVideoUrl } from "@/lib/training/storage";
import {
  DEFAULT_EXERCISE_REST_SECONDS,
  DEFAULT_SET_REST_SECONDS,
  DEFAULT_WARMUP_SECONDS,
  RESTRICTION_LABELS,
  SAFETY_TAG_TO_RESTRICTION,
} from "@/lib/training/constants";
import type {
  CooldownRoutineExercise,
  Exercise,
  ExerciseAlternativeRow,
  ProgramDayExercise,
  RestrictionType,
  SafetyTag,
  TrainingDuration,
  TrainingSettings,
  WarmupRoutineExercise,
  WorkoutExerciseConfig,
} from "@/types/database";

export interface ResolvedExerciseItem {
  configId: string;
  originalExercise: Exercise;
  exercise: Exercise;
  sets: number;
  reps: number | null;
  repsOrSecondsLabel?: string;
  prepSeconds?: number;
  workSeconds: number;
  restBetweenSets: number;
  restAfterExercise: number;
  substitutedFromName: string | null;
  substitutionReason: string | null;
  changeType: "easier_regression" | "movement_pattern_change" | null;
  excluded: boolean;
  excludedReason: string | null;
  signedVideoUrl?: string | null;
  easierAlternativeExercise?: Exercise | null;
  easierAlternativeVideoUrl?: string | null;
}

export interface ResolvedRoutineStep {
  id: string;
  exercise: Exercise;
  prepSeconds?: number;
  durationSeconds: number;
  repsOrSecondsLabel?: string;
  restSeconds?: number;
  substitutedFromName: string | null;
  signedVideoUrl?: string | null;
  easierAlternativeExercise?: Exercise | null;
  easierAlternativeVideoUrl?: string | null;
}

export interface ResolvedSessionPlan {
  durationMinutes: TrainingDuration;
  activeRestrictions: RestrictionType[];
  warmupSkipped: boolean;
  cooldownSkipped: boolean;
  isActiveRecovery?: boolean;
  circuitRounds?: number;
  warmupSteps: ResolvedRoutineStep[];
  warmupTotalSeconds: number;
  mainExercises: ResolvedExerciseItem[];
  excludedExercises: ResolvedExerciseItem[];
  cooldownSteps: ResolvedRoutineStep[];
  cooldownTotalSeconds: number;
  mainEstimatedSeconds: number;
  totalEstimatedSeconds: number;
  needsAdminReview: boolean;
}

export function extractActiveRestrictions(
  safetyTags?: SafetyTag[] | null,
  extraRestrictions?: string[] | null
): RestrictionType[] {
  const set = new Set<RestrictionType>();

  for (const tag of safetyTags ?? []) {
    const mapped = SAFETY_TAG_TO_RESTRICTION[tag];
    if (mapped) set.add(mapped);
  }

  for (const r of extraRestrictions ?? []) {
    if (
      r === "knee" ||
      r === "lower_back" ||
      r === "wrist" ||
      r === "jumping"
    ) {
      set.add(r);
    }
  }

  return Array.from(set);
}

export function getExerciseConflicts(
  exercise: Exercise,
  activeRestrictions: RestrictionType[]
): RestrictionType[] {
  if (activeRestrictions.length === 0) return [];
  const restricted = new Set<string>(exercise.restricted_joints ?? []);
  const conflicts: RestrictionType[] = [];

  for (const req of activeRestrictions) {
    if (req === "jumping" && (exercise.requires_jumping || restricted.has("jumping"))) {
      conflicts.push(req);
    } else if (restricted.has(req)) {
      conflicts.push(req);
    }
  }
  return conflicts;
}

export function resolveExerciseAgainstRestrictions(
  original: Exercise,
  activeRestrictions: RestrictionType[],
  alternatives: ExerciseAlternativeRow[],
  exerciseById: Map<string, Exercise>
): {
  exercise: Exercise;
  substitutedFromName: string | null;
  reason: string | null;
  changeType: "easier_regression" | "movement_pattern_change" | null;
  excluded: boolean;
  excludedReason: string | null;
} {
  const conflicts = getExerciseConflicts(original, activeRestrictions);
  if (conflicts.length === 0) {
    return {
      exercise: original,
      substitutedFromName: null,
      reason: null,
      changeType: null,
      excluded: false,
      excludedReason: null,
    };
  }

  // Must find an alternative matching ANY conflicting restriction while having ZERO conflicts with ALL activeRestrictions
  const candidates = alternatives.filter(
    (a) =>
      a.status === "active" &&
      a.original_exercise_id === original.id &&
      conflicts.includes(a.restriction_type)
  );

  for (const candidate of candidates) {
    const altExercise = exerciseById.get(candidate.alternative_exercise_id);
    if (!altExercise) continue;
    if (altExercise.status === "inactive" || altExercise.status === "draft") {
      continue;
    }
    const altConflicts = getExerciseConflicts(altExercise, activeRestrictions);
    if (altConflicts.length === 0) {
      return {
        exercise: altExercise,
        substitutedFromName: original.name_ar,
        reason: candidate.reason_ar,
        changeType: candidate.change_type,
        excluded: false,
        excludedReason: null,
      };
    }
  }

  // Fallback check: check regression exercise ONLY if it avoids ALL active restrictions
  if (original.regression_exercise_id) {
    const reg = exerciseById.get(original.regression_exercise_id);
    if (
      reg &&
      reg.status !== "inactive" &&
      getExerciseConflicts(reg, activeRestrictions).length === 0
    ) {
      return {
        exercise: reg,
        substitutedFromName: original.name_ar,
        reason: `خيار أسهل يتجنب ${conflicts.map((c) => RESTRICTION_LABELS[c]).join(" و")}.`,
        changeType: "easier_regression",
        excluded: false,
        excludedReason: null,
      };
    }
  }

  // Never invent an alternative or display a conflicting exercise
  return {
    exercise: original,
    substitutedFromName: null,
    reason: null,
    changeType: null,
    excluded: true,
    excludedReason: `تم استبعاد «${original.name_ar}» لتعارضه مع (${conflicts
      .map((c) => RESTRICTION_LABELS[c])
      .join(" + ")}) دون توفر بديل مناسب لجميع القيود معاً — يحتاج مراجعة من الإدارة.`,
  };
}

function estimateSetWorkSeconds(
  reps: number | null,
  explicitSeconds: number | null,
  fallbackSeconds: number
): number {
  if (explicitSeconds && explicitSeconds > 0) return explicitSeconds;
  if (reps && reps > 0) return Math.max(25, Math.min(90, reps * 3));
  return Math.max(25, fallbackSeconds || 40);
}

export function buildResolvedSessionPlan(params: {
  durationMinutes: TrainingDuration;
  activeRestrictions: RestrictionType[];
  settings: TrainingSettings | null;
  warmupItems: WarmupRoutineExercise[];
  cooldownItems: CooldownRoutineExercise[];
  workoutConfigs: WorkoutExerciseConfig[];
  legacyExercises: Exercise[];
  alternatives: ExerciseAlternativeRow[];
  exerciseById: Map<string, Exercise>;
  skipWarmup?: boolean;
  skipCooldown?: boolean;
  allowSkipOverride?: boolean;
  signedVideoMap?: Map<string, string>;
}): ResolvedSessionPlan {
  const {
    durationMinutes,
    activeRestrictions,
    settings,
    warmupItems,
    cooldownItems,
    workoutConfigs,
    legacyExercises,
    alternatives,
    exerciseById,
    skipWarmup = false,
    skipCooldown = false,
    allowSkipOverride = false,
    signedVideoMap = new Map<string, string>(),
  } = params;

  const setRestDefault =
    settings?.default_set_rest_seconds ?? DEFAULT_SET_REST_SECONDS;
  const exRestDefault =
    settings?.default_exercise_rest_seconds ?? DEFAULT_EXERCISE_REST_SECONDS;
  const targetWarmupSeconds =
    settings?.default_warmup_seconds ?? DEFAULT_WARMUP_SECONDS;

  const warmupSkipped = Boolean(allowSkipOverride && skipWarmup);
  const cooldownSkipped = Boolean(allowSkipOverride && skipCooldown);

  // 1. Resolve Warmup movements (excluding/replacing restricted ones and balancing to 300s exact)
  const resolvedWarmups: ResolvedRoutineStep[] = [];
  if (!warmupSkipped) {
    const rawSteps = [...warmupItems]
      .sort((a, b) => a.order_index - b.order_index)
      .map((item) => {
        const orig =
          item.exercise ?? exerciseById.get(item.exercise_id) ?? null;
        if (!orig) return null;
        const resolved = resolveExerciseAgainstRestrictions(
          orig,
          activeRestrictions,
          alternatives,
          exerciseById
        );
        if (resolved.excluded) return null;
        return {
          id: item.id,
          exercise: resolved.exercise,
          durationSeconds: item.duration_seconds,
          substitutedFromName: resolved.substitutedFromName,
          signedVideoUrl:
            resolved.exercise.video_url ||
            resolved.exercise.media_url ||
            (resolved.exercise.video_storage_path
              ? signedVideoMap.get(resolved.exercise.video_storage_path) ?? null
              : null),
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);

    // Normalize warmup durations so total is EXACTLY targetWarmupSeconds (300s)
    if (rawSteps.length > 0) {
      const currentSum = rawSteps.reduce((acc, s) => acc + s.durationSeconds, 0);
      if (currentSum !== targetWarmupSeconds && currentSum > 0) {
        let running = 0;
        for (let i = 0; i < rawSteps.length; i++) {
          if (i === rawSteps.length - 1) {
            rawSteps[i].durationSeconds = Math.max(
              15,
              targetWarmupSeconds - running
            );
          } else {
            const scaled = Math.max(
              15,
              Math.round((rawSteps[i].durationSeconds / currentSum) * targetWarmupSeconds)
            );
            rawSteps[i].durationSeconds = scaled;
            running += scaled;
          }
        }
      }
    }
    resolvedWarmups.push(...rawSteps);
  }

  // 2. Resolve Main Exercises for selected duration (20 / 40 / 60)
  const allMainResolved: ResolvedExerciseItem[] = [];
  if (workoutConfigs.length > 0) {
    const sorted = [...workoutConfigs].sort(
      (a, b) => a.order_index - b.order_index
    );
    for (const cfg of sorted) {
      const enabled =
        durationMinutes <= 20
          ? cfg.enabled_in_15
          : durationMinutes <= 40
            ? cfg.enabled_in_30
            : cfg.enabled_in_45;
      if (!enabled) continue;

      const orig = cfg.exercise ?? exerciseById.get(cfg.exercise_id);
      if (!orig) continue;

      const res = resolveExerciseAgainstRestrictions(
        orig,
        activeRestrictions,
        alternatives,
        exerciseById
      );

      const sets =
        durationMinutes <= 20
          ? cfg.sets_15
          : durationMinutes <= 40
            ? cfg.sets_30
            : cfg.sets_45;
      const reps =
        durationMinutes <= 20
          ? cfg.reps_15
          : durationMinutes <= 40
            ? cfg.reps_30
            : cfg.reps_45;
      const durSec =
        durationMinutes <= 20
          ? cfg.duration_seconds_15
          : durationMinutes <= 40
            ? cfg.duration_seconds_30
            : cfg.duration_seconds_45;
      const restSet =
        durationMinutes <= 20
          ? cfg.rest_between_sets_15
          : durationMinutes <= 40
            ? cfg.rest_between_sets_30
            : cfg.rest_between_sets_45;
      const restEx =
        durationMinutes <= 20
          ? cfg.rest_after_exercise_15
          : durationMinutes <= 40
            ? cfg.rest_after_exercise_30
            : cfg.rest_after_exercise_45;

      allMainResolved.push({
        configId: cfg.id,
        originalExercise: orig,
        exercise: res.exercise,
        sets: Math.max(1, sets),
        reps,
        workSeconds: estimateSetWorkSeconds(
          reps,
          durSec,
          res.exercise.default_duration_seconds ?? res.exercise.work_seconds
        ),
        restBetweenSets: restSet ?? setRestDefault,
        restAfterExercise: restEx ?? exRestDefault,
        substitutedFromName: res.substitutedFromName,
        substitutionReason: res.reason,
        changeType: res.changeType,
        excluded: res.excluded,
        excludedReason: res.excludedReason,
        signedVideoUrl:
          res.exercise.video_url ||
          res.exercise.media_url ||
          (res.exercise.video_storage_path
            ? signedVideoMap.get(res.exercise.video_storage_path) ?? null
            : null),
      });
    }
  } else {
    // Fallback compatibility for legacy workouts without workout_exercises
    const sorted = [...legacyExercises].sort(
      (a, b) => a.order_index - b.order_index
    );
    const legacySets =
      durationMinutes <= 20 ? 2 : durationMinutes <= 40 ? 4 : 4;
    for (const ex of sorted) {
      const res = resolveExerciseAgainstRestrictions(
        ex,
        activeRestrictions,
        alternatives,
        exerciseById
      );
      allMainResolved.push({
        configId: ex.id,
        originalExercise: ex,
        exercise: res.exercise,
        sets: Math.max(1, ex.default_sets ? Math.min(4, legacySets) : legacySets),
        reps: ex.default_reps ?? null,
        workSeconds: estimateSetWorkSeconds(
          ex.default_reps ?? null,
          ex.default_duration_seconds ?? ex.work_seconds,
          ex.work_seconds
        ),
        restBetweenSets: ex.default_rest_seconds || setRestDefault,
        restAfterExercise: exRestDefault,
        substitutedFromName: res.substitutedFromName,
        substitutionReason: res.reason,
        changeType: res.changeType,
        excluded: res.excluded,
        excludedReason: res.excludedReason,
        signedVideoUrl:
          res.exercise.video_url ||
          res.exercise.media_url ||
          (res.exercise.video_storage_path
            ? signedVideoMap.get(res.exercise.video_storage_path) ?? null
            : null),
      });
    }
  }

  const mainExercises = allMainResolved.filter((e) => !e.excluded);
  const excludedExercises = allMainResolved.filter((e) => e.excluded);

  // 3. Resolve Cooldown movements
  const resolvedCooldowns: ResolvedRoutineStep[] = [];
  if (!cooldownSkipped) {
    const rawCd = [...cooldownItems]
      .sort((a, b) => a.order_index - b.order_index)
      .map((item) => {
        const orig =
          item.exercise ?? exerciseById.get(item.exercise_id) ?? null;
        if (!orig) return null;
        const resolved = resolveExerciseAgainstRestrictions(
          orig,
          activeRestrictions,
          alternatives,
          exerciseById
        );
        if (resolved.excluded) return null;
        return {
          id: item.id,
          exercise: resolved.exercise,
          durationSeconds: item.duration_seconds,
          substitutedFromName: resolved.substitutedFromName,
          signedVideoUrl:
            resolved.exercise.video_url ||
            resolved.exercise.media_url ||
            (resolved.exercise.video_storage_path
              ? signedVideoMap.get(resolved.exercise.video_storage_path) ?? null
              : null),
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);
    resolvedCooldowns.push(...rawCd);
  }

  const warmupTotalSeconds = resolvedWarmups.reduce(
    (sum, s) => sum + s.durationSeconds,
    0
  );
  const cooldownTotalSeconds = resolvedCooldowns.reduce(
    (sum, s) => sum + s.durationSeconds,
    0
  );

  // Sum main workout time accurately: NO extra rest after final set or final exercise
  let mainEstimatedSeconds = 0;
  for (let i = 0; i < mainExercises.length; i++) {
    const item = mainExercises[i];
    const workTotal = item.sets * item.workSeconds;
    const setRestsTotal = Math.max(0, item.sets - 1) * item.restBetweenSets;
    const exRestAfter =
      i < mainExercises.length - 1 ? item.restAfterExercise : 0;
    mainEstimatedSeconds += workTotal + setRestsTotal + exRestAfter;
  }

  const totalEstimatedSeconds =
    warmupTotalSeconds + mainEstimatedSeconds + cooldownTotalSeconds;

  return {
    durationMinutes,
    activeRestrictions,
    warmupSkipped,
    cooldownSkipped,
    warmupSteps: resolvedWarmups,
    warmupTotalSeconds,
    mainExercises,
    excludedExercises,
    cooldownSteps: resolvedCooldowns,
    cooldownTotalSeconds,
    mainEstimatedSeconds,
    totalEstimatedSeconds,
    needsAdminReview: excludedExercises.length > 0,
  };
}

export function parseRepsOrSeconds(
  rawLabel: string | null | undefined,
  fallbackSeconds = 40
): {
  reps: number | null;
  seconds: number;
  label: string;
} {
  const label = (rawLabel ?? "").trim();
  if (!label) {
    return {
      reps: null,
      seconds: Math.max(15, fallbackSeconds),
      label: `${Math.max(15, fallbackSeconds)} ثانية`,
    };
  }

  const nums = label.match(/\d+/g)?.map((n) => Number(n)).filter(Number.isFinite) ?? [];
  const lastNum = nums.length > 0 ? nums[nums.length - 1] : null;

  if (label.includes("تكرار")) {
    const reps = lastNum && lastNum > 0 ? lastNum : 12;
    return {
      reps,
      seconds: Math.max(30, Math.min(90, reps * 3)),
      label,
    };
  }

  const seconds =
    lastNum && lastNum > 0 ? lastNum : Math.max(15, fallbackSeconds);
  return {
    reps: null,
    seconds,
    label,
  };
}

function resolveExerciseVideoUrl(
  ex: Exercise,
  signedVideoMap: Map<string, string>
): string | null {
  const publicUrl = cleanVideoUrl(ex.video_url) || cleanVideoUrl(ex.media_url);
  if (publicUrl) return publicUrl;
  if (ex.video_storage_path && ex.video_status === "approved") {
    return signedVideoMap.get(ex.video_storage_path) ?? null;
  }
  return null;
}

function findEasierAlternativeForExercise(
  ex: Exercise,
  section: "warmup" | "main" | "cooldown",
  activeRestrictions: RestrictionType[],
  alternatives: ExerciseAlternativeRow[],
  exerciseById: Map<string, Exercise>,
  exerciseBySlug: Map<string, Exercise>,
  usedExerciseIds: Set<string>,
  seedIdx: number
): Exercise | null {
  const slugKey = ex.safe_alternative_slug || ex.easier_alternative_id;
  if (slugKey) {
    const bySlug = exerciseBySlug.get(slugKey);
    if (bySlug && bySlug.id !== ex.id) {
      return bySlug;
    }
  }

  if (ex.regression_exercise_id) {
    const byReg = exerciseById.get(ex.regression_exercise_id);
    if (byReg && byReg.id !== ex.id) return byReg;
  }

  const explicitAlt = alternatives.find(
    (a) => a.status === "active" && a.original_exercise_id === ex.id
  );
  if (explicitAlt) {
    const alt = exerciseById.get(explicitAlt.alternative_exercise_id);
    if (alt && alt.id !== ex.id) return alt;
  }

  // Fallback low-impact alternative from the same library section
  const all = Array.from(exerciseById.values());
  const pool = all.filter((candidate) => {
    if (candidate.id === ex.id) return false;
    if (section === "warmup") return candidate.category === "warmup";
    if (section === "cooldown") return candidate.category === "cooldown";
    if (candidate.category === "warmup" || candidate.category === "cooldown") {
      return false;
    }
    if (candidate.requires_jumping) return false;
    if (getExerciseConflicts(candidate, activeRestrictions).length > 0) {
      return false;
    }
    return !usedExerciseIds.has(candidate.id);
  });

  if (pool.length > 0) {
    return pool[seedIdx % pool.length];
  }
  return null;
}

/**
 * Builds the session plan directly from normalized Supabase `program_day_exercises` rows.
 */
export function buildPlanFromProgramDayExercises(params: {
  durationMinutes: TrainingDuration;
  isActiveRecovery?: boolean;
  activeRestrictions: RestrictionType[];
  settings: TrainingSettings | null;
  dayExercises: ProgramDayExercise[];
  alternatives: ExerciseAlternativeRow[];
  exerciseById: Map<string, Exercise>;
  exerciseBySlug: Map<string, Exercise>;
  signedVideoMap: Map<string, string>;
}): ResolvedSessionPlan {
  const {
    durationMinutes,
    isActiveRecovery = false,
    activeRestrictions,
    settings,
    dayExercises,
    alternatives,
    exerciseById,
    exerciseBySlug,
    signedVideoMap,
  } = params;

  const defaultExRest =
    settings?.default_exercise_rest_seconds ?? DEFAULT_EXERCISE_REST_SECONDS;

  const sortedBySection = (sec: "warmup" | "main" | "cooldown") =>
    dayExercises
      .filter((row) => row.section === sec)
      .sort((a, b) => a.order_index - b.order_index);

  const warmupRows = sortedBySection("warmup");
  const mainRows = sortedBySection("main");
  const cooldownRows = sortedBySection("cooldown");

  const resolveRowExercise = (orig: Exercise) => {
    const conflicts = getExerciseConflicts(orig, activeRestrictions);
    if (conflicts.length === 0) {
      return {
        exercise: orig,
        substitutedFromName: null,
        substitutionReason: null,
        changeType: null,
      };
    }

    const slugKey = orig.safe_alternative_slug || orig.easier_alternative_id;
    if (slugKey) {
      let curr: Exercise | undefined = exerciseBySlug.get(slugKey);
      const visited = new Set<string>([orig.id]);
      for (let hop = 0; hop < 4 && curr; hop++) {
        if (visited.has(curr.id)) break;
        visited.add(curr.id);
        if (getExerciseConflicts(curr, activeRestrictions).length === 0) {
          return {
            exercise: curr,
            substitutedFromName: orig.name_ar,
            substitutionReason: `بديل آمن (${conflicts
              .map((c) => RESTRICTION_LABELS[c])
              .join(" • ")})`,
            changeType: "easier_regression" as const,
          };
        }
        const nextSlug = curr.safe_alternative_slug || curr.easier_alternative_id;
        curr = nextSlug ? exerciseBySlug.get(nextSlug) : undefined;
      }
    }

    const fallback = resolveExerciseAgainstRestrictions(
      orig,
      activeRestrictions,
      alternatives,
      exerciseById
    );
    return {
      exercise: fallback.exercise,
      substitutedFromName: fallback.substitutedFromName,
      substitutionReason: fallback.reason,
      changeType: fallback.changeType,
    };
  };

  const usedWarmupIds = new Set(warmupRows.map((r) => r.exercise_id));
  const warmupSteps: ResolvedRoutineStep[] = warmupRows
    .map((row, idx) => {
      const orig = row.exercise ?? exerciseById.get(row.exercise_id);
      if (!orig) return null;
      const res = resolveRowExercise(orig);
      const parsed = parseRepsOrSeconds(
        row.reps_or_seconds,
        res.exercise.work_seconds || 40
      );
      const altEx = findEasierAlternativeForExercise(
        res.exercise,
        "warmup",
        activeRestrictions,
        alternatives,
        exerciseById,
        exerciseBySlug,
        usedWarmupIds,
        idx
      );
      return {
        id: row.id,
        exercise: res.exercise,
        prepSeconds: 10,
        durationSeconds: parsed.seconds,
        repsOrSecondsLabel: parsed.label,
        restSeconds: row.rest_seconds || 15,
        substitutedFromName: res.substitutedFromName,
        signedVideoUrl: resolveExerciseVideoUrl(res.exercise, signedVideoMap),
        easierAlternativeExercise: altEx,
        easierAlternativeVideoUrl: altEx
          ? resolveExerciseVideoUrl(altEx, signedVideoMap)
          : null,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const usedMainIds = new Set(mainRows.map((r) => r.exercise_id));
  const mainExercises: ResolvedExerciseItem[] = mainRows
    .map((row, idx) => {
      const orig = row.exercise ?? exerciseById.get(row.exercise_id);
      if (!orig) return null;
      const res = resolveRowExercise(orig);
      const parsed = parseRepsOrSeconds(
        row.reps_or_seconds,
        res.exercise.work_seconds || 40
      );
      const restSec =
        row.rest_seconds > 0 ? row.rest_seconds : defaultExRest;
      const altEx = findEasierAlternativeForExercise(
        res.exercise,
        "main",
        activeRestrictions,
        alternatives,
        exerciseById,
        exerciseBySlug,
        usedMainIds,
        idx
      );
      return {
        configId: row.id,
        originalExercise: orig,
        exercise: res.exercise,
        sets: Math.max(1, row.sets || 2),
        reps: parsed.reps,
        repsOrSecondsLabel: parsed.label,
        prepSeconds: 10,
        workSeconds: parsed.seconds,
        restBetweenSets: restSec,
        restAfterExercise: restSec,
        substitutedFromName: res.substitutedFromName,
        substitutionReason: res.substitutionReason,
        changeType: res.changeType,
        excluded: false,
        excludedReason: null,
        signedVideoUrl: resolveExerciseVideoUrl(res.exercise, signedVideoMap),
        easierAlternativeExercise: altEx,
        easierAlternativeVideoUrl: altEx
          ? resolveExerciseVideoUrl(altEx, signedVideoMap)
          : null,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const usedCooldownIds = new Set(cooldownRows.map((r) => r.exercise_id));
  const cooldownSteps: ResolvedRoutineStep[] = cooldownRows
    .map((row, idx) => {
      const orig = row.exercise ?? exerciseById.get(row.exercise_id);
      if (!orig) return null;
      const res = resolveRowExercise(orig);
      const parsed = parseRepsOrSeconds(
        row.reps_or_seconds,
        res.exercise.work_seconds || 45
      );
      const altEx = findEasierAlternativeForExercise(
        res.exercise,
        "cooldown",
        activeRestrictions,
        alternatives,
        exerciseById,
        exerciseBySlug,
        usedCooldownIds,
        idx
      );
      return {
        id: row.id,
        exercise: res.exercise,
        prepSeconds: 10,
        durationSeconds: parsed.seconds,
        repsOrSecondsLabel: parsed.label,
        restSeconds: row.rest_seconds || 15,
        substitutedFromName: res.substitutedFromName,
        signedVideoUrl: resolveExerciseVideoUrl(res.exercise, signedVideoMap),
        easierAlternativeExercise: altEx,
        easierAlternativeVideoUrl: altEx
          ? resolveExerciseVideoUrl(altEx, signedVideoMap)
          : null,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const warmupTotalSeconds = warmupSteps.reduce(
    (sum, s) => sum + s.durationSeconds + (s.restSeconds ?? 0),
    0
  );
  const cooldownTotalSeconds = cooldownSteps.reduce(
    (sum, s) => sum + s.durationSeconds + (s.restSeconds ?? 0),
    0
  );

  let mainEstimatedSeconds = 0;
  for (let i = 0; i < mainExercises.length; i++) {
    const item = mainExercises[i];
    const workTotal = item.sets * item.workSeconds;
    const setRestsTotal = Math.max(0, item.sets - 1) * item.restBetweenSets;
    const exRestAfter =
      i < mainExercises.length - 1 ? item.restAfterExercise : 0;
    mainEstimatedSeconds += workTotal + setRestsTotal + exRestAfter;
  }

  return {
    durationMinutes,
    activeRestrictions,
    warmupSkipped: warmupSteps.length === 0,
    cooldownSkipped: cooldownSteps.length === 0,
    isActiveRecovery,
    warmupSteps,
    warmupTotalSeconds,
    mainExercises,
    excludedExercises: [],
    cooldownSteps,
    cooldownTotalSeconds,
    mainEstimatedSeconds,
    totalEstimatedSeconds:
      warmupTotalSeconds + mainEstimatedSeconds + cooldownTotalSeconds,
    needsAdminReview: false,
  };
}
