"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
  Flame,
  Info,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Sparkles,
  Trophy,
  Wind,
  X,
  Zap,
} from "lucide-react";
import { ExerciseVideoFrame } from "@/components/ExerciseVideoFrame";
import {
  readFatLossQuizStatusFromStorage,
  readOnboardingFromStorage,
} from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import type { ResolvedExerciseItem, ResolvedSessionPlan } from "@/lib/training/alternatives";
import {
  CATEGORY_LABEL_MAP,
  RESTRICTION_LABELS,
} from "@/lib/training/constants";
import type {
  CompleteWorkoutResult,
  TrainingDuration,
  Workout,
} from "@/types/database";

interface PlanMeta {
  title: string;
  dayTitle?: string;
  goalAr: string | null;
  level: string;
  dayNumber: number;
  weekPhase: string | null;
  dayType?: "training" | "recovery" | "rest" | "assessment";
  estimatedMinutes?: number;
  defaultRestSeconds?: number;
  programDayId?: string | null;
  coverImageUrl?: string;
  fallbackCoverUrl?: string;
}

interface WorkoutSessionClientProps {
  userId: string;
  workout: Workout;
  planMeta: PlanMeta;
  initialDuration: TrainingDuration;
  plansByDuration: Record<TrainingDuration, ResolvedSessionPlan>;
}

type PlayerStage =
  | "prep"
  | "warmup"
  | "exercise"
  | "set_rest"
  | "exercise_rest"
  | "cooldown"
  | "completed";

interface SessionRuntimeState {
  mode: "preview" | "player";
  duration: TrainingDuration;
  stage: PlayerStage;
  warmupIndex: number;
  exerciseIndex: number;
  setIndex: number;
  cooldownIndex: number;
  restNextStage?: "warmup" | "exercise" | "cooldown";
  restNextIndex?: number;
  restDurationSeconds?: number;
  secondsLeft: number;
  isTimedStage: boolean;
  isPaused: boolean;
  extraRestAddedSeconds: number;
  skippedExerciseIds: string[];
  completedExercisesCount: number;
}

const LEVEL_LABELS: Record<string, string> = {
  beginner: "مبتدئ",
  intermediate: "متوسط",
  advanced: "متقدم",
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatTotalLabel(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (secs === 0) return `${mins} دقيقة`;
  return `${mins} د ${secs} ث`;
}

function isPreviewImageUrl(url: string): boolean {
  const clean = url.toLowerCase().split("?")[0];
  return (
    clean.endsWith(".jpg") ||
    clean.endsWith(".jpeg") ||
    clean.endsWith(".png") ||
    clean.endsWith(".webp") ||
    clean.endsWith(".gif")
  );
}

function PreviewMediaThumb({
  src,
  alt,
}: {
  src: string | null | undefined;
  alt: string;
}) {
  if (src) {
    if (isPreviewImageUrl(src)) {
      return (
        <div className="relative h-14 w-16 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#161B22]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} className="h-full w-full object-cover" />
        </div>
      );
    }
    return (
      <div className="relative h-14 w-16 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#161B22]">
        <video
          src={src}
          muted
          playsInline
          preload="metadata"
          className="h-full w-full object-cover"
        />
      </div>
    );
  }
  return (
    <div className="flex h-14 w-16 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#161B22] text-[#9CA3AF]">
      <Dumbbell className="h-5 w-5 opacity-70" />
    </div>
  );
}

function subscribeStorage(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

export function WorkoutSessionClient({
  userId,
  workout,
  planMeta,
  initialDuration,
  plansByDuration,
}: WorkoutSessionClientProps) {
  const router = useRouter();
  const storageKey = `homegym_session_${userId}_${workout.id}`;
  const completionLockRef = useRef(false);
  const defaultRestSeconds = Math.max(
    5,
    planMeta.defaultRestSeconds ?? 30
  );

  const savedSessionRaw = useSyncExternalStore(
    subscribeStorage,
    () => {
      try {
        return window.sessionStorage.getItem(storageKey);
      } catch {
        return null;
      }
    },
    () => null
  );

  const parsedSavedSession = useMemo<SessionRuntimeState | null>(() => {
    if (!savedSessionRaw) return null;
    try {
      const parsed = JSON.parse(savedSessionRaw) as SessionRuntimeState;
      if (
        parsed &&
        parsed.mode === "player" &&
        parsed.stage !== "completed" &&
        (parsed.duration === 20 || parsed.duration === 40 || parsed.duration === 60)
      ) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }, [savedSessionRaw]);

  const [state, setState] = useState<SessionRuntimeState>({
    mode: "preview",
    duration: initialDuration,
    stage: "warmup",
    warmupIndex: 0,
    exerciseIndex: 0,
    setIndex: 0,
    cooldownIndex: 0,
    secondsLeft: 0,
    isTimedStage: false,
    isPaused: false,
    extraRestAddedSeconds: 0,
    skippedExerciseIds: [],
    completedExercisesCount: 0,
  });

  const [expandedPreviewId, setExpandedPreviewId] = useState<string | null>(null);
  const [swappedMap, setSwappedMap] = useState<Record<string, boolean>>({});
  const preferLowImpactFromStorage = useSyncExternalStore(
    subscribeStorage,
    () => {
      const fl = readFatLossQuizStatusFromStorage();
      if (
        fl?.physical_concern === "low_impact" ||
        fl?.physical_concern === "no_jumping"
      ) {
        return true;
      }
      const ob = readOnboardingFromStorage();
      return Boolean(
        ob?.safety_tags?.includes("no_jumping") ||
          ob?.physical_concern === "low_impact" ||
          ob?.physical_concern === "no_jumping"
      );
    },
    () => false
  );
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [showSkipExerciseConfirm, setShowSkipExerciseConfirm] = useState(false);
  const [showStepsDrawer, setShowStepsDrawer] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [completionResult, setCompletionResult] =
    useState<CompleteWorkoutResult | null>(null);
  const [dismissedResumeBanner, setDismissedResumeBanner] = useState(false);

  const toggleSwap = useCallback((itemKey: string) => {
    setSwappedMap((prev) => ({
      ...prev,
      [itemKey]: !prev[itemKey],
    }));
  }, []);

  const effectivePlansByDuration = useMemo(() => {
    const mapPlan = (plan: ResolvedSessionPlan): ResolvedSessionPlan => ({
      ...plan,
      warmupSteps: plan.warmupSteps.map((step) => {
        if (!swappedMap[step.id] || !step.easierAlternativeExercise) {
          return step;
        }
        return {
          ...step,
          exercise: step.easierAlternativeExercise,
          signedVideoUrl: step.easierAlternativeVideoUrl ?? null,
          substitutedFromName: step.exercise.name_ar,
          easierAlternativeExercise: step.exercise,
          easierAlternativeVideoUrl: step.signedVideoUrl,
        };
      }),
      mainExercises: plan.mainExercises.map((item) => {
        const autoLowImpactSwap =
          preferLowImpactFromStorage &&
          Boolean(item.exercise.requires_jumping) &&
          !item.substitutedFromName &&
          Boolean(item.easierAlternativeExercise) &&
          !item.easierAlternativeExercise?.requires_jumping;

        const shouldSwap = Boolean(swappedMap[item.configId]) !== autoLowImpactSwap;
        if (!shouldSwap || !item.easierAlternativeExercise) {
          return item;
        }
        return {
          ...item,
          exercise: item.easierAlternativeExercise,
          signedVideoUrl: item.easierAlternativeVideoUrl ?? null,
          substitutedFromName: item.exercise.name_ar,
          substitutionReason: autoLowImpactSwap
            ? "بديل منخفض التأثير بدون قفز"
            : "تبديل يدوي من شاشة المعاينة",
          easierAlternativeExercise: item.exercise,
          easierAlternativeVideoUrl: item.signedVideoUrl,
        };
      }),
      cooldownSteps: plan.cooldownSteps.map((step) => {
        if (!swappedMap[step.id] || !step.easierAlternativeExercise) {
          return step;
        }
        return {
          ...step,
          exercise: step.easierAlternativeExercise,
          signedVideoUrl: step.easierAlternativeVideoUrl ?? null,
          substitutedFromName: step.exercise.name_ar,
          easierAlternativeExercise: step.exercise,
          easierAlternativeVideoUrl: step.signedVideoUrl,
        };
      }),
    });

    return {
      20: mapPlan(plansByDuration[20]),
      40: mapPlan(plansByDuration[40]),
      60: mapPlan(plansByDuration[60]),
    } as Record<TrainingDuration, ResolvedSessionPlan>;
  }, [plansByDuration, swappedMap, preferLowImpactFromStorage]);

  const activePlan =
    effectivePlansByDuration[state.duration] ?? effectivePlansByDuration[20];

  const persistRuntime = useCallback(
    (next: SessionRuntimeState) => {
      if (typeof window === "undefined") return;
      try {
        if (next.mode === "player" && next.stage !== "completed") {
          window.sessionStorage.setItem(storageKey, JSON.stringify(next));
        } else if (next.stage === "completed") {
          window.sessionStorage.removeItem(storageKey);
        }
      } catch {
        // Ignore storage quota issues safely
      }
    },
    [storageKey]
  );

  const clearPersistedRuntime = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  }, [storageKey]);

  const updateRuntime = useCallback(
    (updater: (prev: SessionRuntimeState) => SessionRuntimeState) => {
      setState((prev) => {
        const next = updater(prev);
        persistRuntime(next);
        return next;
      });
    },
    [persistRuntime]
  );

  const triggerCompleteWorkout = useCallback(
    async (durationMins: TrainingDuration) => {
      if (completionLockRef.current) return;
      completionLockRef.current = true;
      setIsCompleting(true);
      setCompletionError(null);

      try {
        const supabase = createClient();
        const effectiveMins = Math.max(
          1,
          planMeta.dayType === "rest"
            ? planMeta.estimatedMinutes || 5
            : planMeta.estimatedMinutes && planMeta.estimatedMinutes > 0
              ? planMeta.estimatedMinutes
              : durationMins
        );
        const { data, error } = await supabase.rpc("complete_workout", {
          p_workout_id: workout.id,
          p_duration_minutes: effectiveMins,
        });

        if (error || !data) {
          completionLockRef.current = false;
          setIsCompleting(false);
          setCompletionError(
            "تعذّر حفظ نتيجة التمرين الآن. تحقق من اتصالك وحاول مجدداً."
          );
          return;
        }

        clearPersistedRuntime();
        setCompletionResult(data as CompleteWorkoutResult);
        setIsCompleting(false);
      } catch {
        completionLockRef.current = false;
        setIsCompleting(false);
        setCompletionError("حدث خطأ غير متوقع أثناء حفظ الجلسة.");
      }
    },
    [clearPersistedRuntime, workout.id]
  );

  const startExerciseAt = useCallback(
    (
      prev: SessionRuntimeState,
      plan: ResolvedSessionPlan,
      exIdx: number,
      sIdx: number
    ): SessionRuntimeState => {
      const targetEx = plan.mainExercises[exIdx];
      if (!targetEx) {
        if (!plan.cooldownSkipped && plan.cooldownSteps.length > 0) {
          return {
            ...prev,
            mode: "player",
            stage: "cooldown",
            cooldownIndex: 0,
            secondsLeft: plan.cooldownSteps[0].durationSeconds,
            isTimedStage: true,
            isPaused: false,
          };
        }
        return {
          ...prev,
          mode: "player",
          stage: "completed",
          secondsLeft: 0,
          isTimedStage: false,
          isPaused: false,
        };
      }

      const timedExercise =
        targetEx.reps === null || targetEx.reps <= 0;

      return {
        ...prev,
        mode: "player",
        stage: "exercise",
        exerciseIndex: exIdx,
        setIndex: sIdx,
        secondsLeft: timedExercise ? targetEx.workSeconds : 0,
        isTimedStage: timedExercise,
        isPaused: false,
      };
    },
    []
  );

  const startRestTarget = useCallback(
    (
      prev: SessionRuntimeState,
      plan: ResolvedSessionPlan
    ): SessionRuntimeState => {
      const targetStage = prev.restNextStage ?? "exercise";
      const targetIndex =
        prev.restNextIndex !== undefined
          ? prev.restNextIndex
          : prev.exerciseIndex + 1;

      if (targetStage === "warmup") {
        const wStep = plan.warmupSteps[targetIndex];
        if (wStep) {
          return {
            ...prev,
            mode: "player",
            stage: "warmup",
            warmupIndex: targetIndex,
            restNextStage: undefined,
            restNextIndex: undefined,
            secondsLeft: wStep.durationSeconds,
            isTimedStage: true,
            isPaused: false,
          };
        }
        return startExerciseAt(prev, plan, 0, 0);
      }

      if (targetStage === "cooldown") {
        const cStep = plan.cooldownSteps[targetIndex];
        if (cStep) {
          return {
            ...prev,
            mode: "player",
            stage: "cooldown",
            cooldownIndex: targetIndex,
            restNextStage: undefined,
            restNextIndex: undefined,
            secondsLeft: cStep.durationSeconds,
            isTimedStage: true,
            isPaused: false,
          };
        }
        return {
          ...prev,
          mode: "player",
          stage: "completed",
          restNextStage: undefined,
          restNextIndex: undefined,
          secondsLeft: 0,
          isTimedStage: false,
          isPaused: false,
        };
      }

      return startExerciseAt(
        {
          ...prev,
          restNextStage: undefined,
          restNextIndex: undefined,
        },
        plan,
        targetIndex,
        0
      );
    },
    [startExerciseAt]
  );

  const enterMandatoryRest = useCallback(
    (
      prev: SessionRuntimeState,
      nextStage: "warmup" | "exercise" | "cooldown",
      nextIndex: number,
      restSeconds = defaultRestSeconds
    ): SessionRuntimeState => {
      const safeRest = Math.max(5, restSeconds);
      return {
        ...prev,
        mode: "player",
        stage: "exercise_rest",
        restNextStage: nextStage,
        restNextIndex: nextIndex,
        restDurationSeconds: safeRest,
        secondsLeft: safeRest,
        isTimedStage: true,
        isPaused: false,
      };
    },
    [defaultRestSeconds]
  );

  const advanceAfterExerciseSet = useCallback(
    (
      prev: SessionRuntimeState,
      plan: ResolvedSessionPlan
    ): SessionRuntimeState => {
      const currentEx = plan.mainExercises[prev.exerciseIndex];
      if (!currentEx) {
        return startExerciseAt(prev, plan, prev.exerciseIndex, 0);
      }

      const hasMoreSets = prev.setIndex + 1 < currentEx.sets;
      if (hasMoreSets) {
        const setRest = Math.max(
          5,
          currentEx.restBetweenSets || defaultRestSeconds
        );
        return {
          ...prev,
          stage: "set_rest",
          restNextStage: undefined,
          restNextIndex: undefined,
          restDurationSeconds: setRest,
          secondsLeft: setRest,
          isTimedStage: true,
          isPaused: false,
        };
      }

      // Finished final set of current exercise -> rest before next exercise (except final exercise of whole session)
      const nextExIdx = prev.exerciseIndex + 1;
      const updatedCompleted = prev.completedExercisesCount + 1;
      const exRest = Math.max(
        5,
        currentEx.restAfterExercise ||
          currentEx.restBetweenSets ||
          defaultRestSeconds
      );

      if (nextExIdx < plan.mainExercises.length) {
        return enterMandatoryRest(
          { ...prev, completedExercisesCount: updatedCompleted },
          "exercise",
          nextExIdx,
          exRest
        );
      }

      if (!plan.cooldownSkipped && plan.cooldownSteps.length > 0) {
        return enterMandatoryRest(
          { ...prev, completedExercisesCount: updatedCompleted },
          "cooldown",
          0,
          exRest
        );
      }

      return {
        ...prev,
        completedExercisesCount: updatedCompleted,
        stage: "completed",
        restNextStage: undefined,
        restNextIndex: undefined,
        secondsLeft: 0,
        isTimedStage: false,
        isPaused: false,
      };
    },
    [defaultRestSeconds, enterMandatoryRest, startExerciseAt]
  );

  const advanceStageOnZero = useCallback(
    (prev: SessionRuntimeState, plan: ResolvedSessionPlan): SessionRuntimeState => {
      if (prev.stage === "prep") {
        if (!plan.warmupSkipped && plan.warmupSteps.length > 0) {
          return {
            ...prev,
            mode: "player",
            stage: "warmup",
            warmupIndex: 0,
            secondsLeft: plan.warmupSteps[0].durationSeconds,
            isTimedStage: true,
            isPaused: false,
          };
        }
        return startExerciseAt(prev, plan, 0, 0);
      }

      if (prev.stage === "warmup") {
        const currentWarmupStep = plan.warmupSteps[prev.warmupIndex];
        const warmupRest = Math.max(
          5,
          currentWarmupStep?.restSeconds ?? defaultRestSeconds
        );
        const nextIdx = prev.warmupIndex + 1;
        if (nextIdx < plan.warmupSteps.length) {
          return enterMandatoryRest(prev, "warmup", nextIdx, warmupRest);
        }
        if (plan.mainExercises.length > 0) {
          return enterMandatoryRest(prev, "exercise", 0, warmupRest);
        }
        if (!plan.cooldownSkipped && plan.cooldownSteps.length > 0) {
          return enterMandatoryRest(prev, "cooldown", 0, warmupRest);
        }
        return {
          ...prev,
          stage: "completed",
          secondsLeft: 0,
          isTimedStage: false,
          isPaused: false,
        };
      }

      if (prev.stage === "exercise") {
        return advanceAfterExerciseSet(prev, plan);
      }

      if (prev.stage === "set_rest") {
        return startExerciseAt(prev, plan, prev.exerciseIndex, prev.setIndex + 1);
      }

      if (prev.stage === "exercise_rest") {
        return startRestTarget(prev, plan);
      }

      if (prev.stage === "cooldown") {
        const currentCooldownStep = plan.cooldownSteps[prev.cooldownIndex];
        const cooldownRest = Math.max(
          5,
          currentCooldownStep?.restSeconds ?? defaultRestSeconds
        );
        const nextIdx = prev.cooldownIndex + 1;
        if (nextIdx < plan.cooldownSteps.length) {
          return enterMandatoryRest(prev, "cooldown", nextIdx, cooldownRest);
        }
        return {
          ...prev,
          stage: "completed",
          secondsLeft: 0,
          isTimedStage: false,
          isPaused: false,
        };
      }

      return prev;
    },
    [
      advanceAfterExerciseSet,
      defaultRestSeconds,
      enterMandatoryRest,
      startExerciseAt,
      startRestTarget,
    ]
  );

  // Trigger complete_workout strictly once when entering completed state
  useEffect(() => {
    if (
      state.mode === "player" &&
      state.stage === "completed" &&
      !completionResult &&
      !isCompleting &&
      !completionError
    ) {
      const timerId = window.setTimeout(() => {
        void triggerCompleteWorkout(state.duration);
      }, 0);
      return () => window.clearTimeout(timerId);
    }
  }, [
    completionError,
    completionResult,
    isCompleting,
    state.duration,
    state.mode,
    state.stage,
    triggerCompleteWorkout,
  ]);

  // Countdown tick engine (strictly idle while in preview or paused or rep-based stage)
  useEffect(() => {
    if (
      state.mode !== "player" ||
      state.stage === "completed" ||
      state.isPaused ||
      !state.isTimedStage
    ) {
      return;
    }

    const interval = window.setInterval(() => {
      setState((prev) => {
        if (
          prev.mode !== "player" ||
          prev.isPaused ||
          !prev.isTimedStage ||
          prev.stage === "completed"
        ) {
          return prev;
        }
        if (prev.secondsLeft > 1) {
          const ticked = { ...prev, secondsLeft: prev.secondsLeft - 1 };
          persistRuntime(ticked);
          return ticked;
        }
        const planForState =
          effectivePlansByDuration[prev.duration] ??
          effectivePlansByDuration[20];
        const next = advanceStageOnZero(prev, planForState);
        persistRuntime(next);
        return next;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [
    advanceStageOnZero,
    effectivePlansByDuration,
    persistRuntime,
    state.isPaused,
    state.isTimedStage,
    state.mode,
    state.stage,
  ]);

  const handleStartSession = () => {
    if (
      activePlan.mainExercises.length === 0 &&
      activePlan.warmupSteps.length === 0
    ) {
      return;
    }

    clearPersistedRuntime();
    setDismissedResumeBanner(true);

    // Strict 10-second countdown before the first exercise begins
    const prepSeconds = 10;

    updateRuntime((prev) => ({
      ...prev,
      mode: "player",
      stage: "prep",
      warmupIndex: 0,
      exerciseIndex: 0,
      setIndex: 0,
      cooldownIndex: 0,
      secondsLeft: prepSeconds,
      isTimedStage: true,
      isPaused: false,
      extraRestAddedSeconds: 0,
      skippedExerciseIds: [],
      completedExercisesCount: 0,
    }));
  };

  const handleResumeSavedSession = () => {
    if (!parsedSavedSession) return;
    setDismissedResumeBanner(true);
    setState({ ...parsedSavedSession, isPaused: false });
  };

  const handleAddExtraRest15 = () => {
    updateRuntime((prev) => {
      if (prev.stage !== "set_rest" && prev.stage !== "exercise_rest") {
        return prev;
      }
      return {
        ...prev,
        secondsLeft: prev.secondsLeft + 15,
        extraRestAddedSeconds: prev.extraRestAddedSeconds + 15,
      };
    });
  };

  const handleSkipCurrentRest = () => {
    updateRuntime((prev) => {
      if (prev.stage === "set_rest") {
        return startExerciseAt(
          prev,
          activePlan,
          prev.exerciseIndex,
          prev.setIndex + 1
        );
      }
      if (prev.stage === "exercise_rest") {
        return startRestTarget(prev, activePlan);
      }
      return prev;
    });
  };

  const handleCompleteCurrentSet = () => {
    updateRuntime((prev) => {
      if (
        prev.stage === "prep" ||
        prev.stage === "warmup" ||
        prev.stage === "cooldown"
      ) {
        return advanceStageOnZero(prev, activePlan);
      }
      if (prev.stage === "exercise") {
        return advanceAfterExerciseSet(prev, activePlan);
      }
      return prev;
    });
  };

  const handleConfirmSkipWholeExercise = () => {
    setShowSkipExerciseConfirm(false);
    updateRuntime((prev) => {
      if (prev.stage !== "exercise") return prev;
      const current = activePlan.mainExercises[prev.exerciseIndex];
      const nextSkipped = current
        ? [...prev.skippedExerciseIds, current.configId]
        : prev.skippedExerciseIds;

      const exRest = Math.max(
        5,
        current?.restAfterExercise ||
          current?.restBetweenSets ||
          defaultRestSeconds
      );

      const nextExIdx = prev.exerciseIndex + 1;
      if (nextExIdx < activePlan.mainExercises.length) {
        return enterMandatoryRest(
          { ...prev, skippedExerciseIds: nextSkipped },
          "exercise",
          nextExIdx,
          exRest
        );
      }

      if (!activePlan.cooldownSkipped && activePlan.cooldownSteps.length > 0) {
        return enterMandatoryRest(
          { ...prev, skippedExerciseIds: nextSkipped },
          "cooldown",
          0,
          exRest
        );
      }

      return {
        ...prev,
        skippedExerciseIds: nextSkipped,
        stage: "completed",
        secondsLeft: 0,
        isTimedStage: false,
        isPaused: false,
      };
    });
  };

  // Compute progress percentage across Warmup -> Main -> Cooldown
  const sessionProgressPercent = useMemo(() => {
    const totalUnits =
      activePlan.warmupSteps.length +
      activePlan.mainExercises.reduce((s, e) => s + e.sets, 0) +
      activePlan.cooldownSteps.length;
    if (totalUnits === 0) return 0;

    let doneUnits = 0;
    if (state.stage === "warmup") {
      doneUnits = state.warmupIndex;
    } else if (
      state.stage === "exercise" ||
      state.stage === "set_rest" ||
      state.stage === "exercise_rest"
    ) {
      doneUnits = activePlan.warmupSteps.length;
      for (let i = 0; i < state.exerciseIndex; i++) {
        doneUnits += activePlan.mainExercises[i]?.sets ?? 0;
      }
      doneUnits += state.setIndex + (state.stage === "set_rest" ? 1 : 0);
      if (state.stage === "exercise_rest") {
        doneUnits =
          activePlan.warmupSteps.length +
          activePlan.mainExercises
            .slice(0, state.exerciseIndex + 1)
            .reduce((s, e) => s + e.sets, 0);
      }
    } else if (state.stage === "cooldown") {
      doneUnits =
        activePlan.warmupSteps.length +
        activePlan.mainExercises.reduce((s, e) => s + e.sets, 0) +
        state.cooldownIndex;
    } else if (state.stage === "completed") {
      return 100;
    }

    return Math.min(100, Math.round((doneUnits / totalUnits) * 100));
  }, [activePlan, state]);

  // =========================================================================
  // STAGE 1: SESSION PREVIEW SCREEN
  // =========================================================================
  if (state.mode === "preview") {
    const isRestDay = planMeta.dayType === "rest";
    const isRecoveryDay = planMeta.dayType === "recovery";
    const isAssessmentDay = planMeta.dayType === "assessment";
    const hasBlockedEmptySession =
      !isRestDay &&
      activePlan.mainExercises.length === 0 &&
      activePlan.warmupSteps.length === 0;
    const totalPreviewExercises =
      (activePlan.warmupSkipped ? 0 : activePlan.warmupSteps.length) +
      activePlan.mainExercises.length +
      (activePlan.cooldownSkipped ? 0 : activePlan.cooldownSteps.length);
    const previewMinutes =
      planMeta.estimatedMinutes && planMeta.estimatedMinutes > 0
        ? planMeta.estimatedMinutes
        : state.duration;
    const coverSrc =
      planMeta.coverImageUrl ||
      planMeta.fallbackCoverUrl ||
      "/images/workouts/full-body-beginner.jpg";
    const coverFallback =
      planMeta.fallbackCoverUrl || "/images/workouts/full-body-beginner.jpg";

    const handleCompleteDayDirectly = () => {
      updateRuntime((prev) => ({
        ...prev,
        mode: "player",
        stage: "completed",
        secondsLeft: 0,
        isTimedStage: false,
        isPaused: false,
      }));
    };

    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col overflow-x-hidden bg-[#0E1117] px-4 pb-28 pt-5 text-[#FFFFFF]">
        {/* Top Navigation */}
        <header className="mb-4 flex items-center justify-between">
          <Link
            href="/dashboard"
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#161B22] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-white/25"
          >
            <ArrowRight className="h-4 w-4" />
            <span>العودة للرئيسية</span>
          </Link>

          <span className="rounded-xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 px-3 py-1.5 text-xs font-bold text-[#C8FF00]">
            معاينة التمرين
          </span>
        </header>

        {/* Resume Banner if unfinished session exists in sessionStorage */}
        {parsedSavedSession && !dismissedResumeBanner && (
          <div className="mb-4 rounded-2xl border border-[#FF6B00]/40 bg-[#FF6B00]/10 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="font-heading text-sm font-bold text-white">
                  لديك جلسة قيد التنفيذ لم تكتمل بعد
                </p>
                <p className="text-xs text-[#9CA3AF]">
                  يمكنك استئناف الجلسة من النقطة التي توقفت عندها دون فقدان
                  تقدمك.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResumeSavedSession}
                  className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 py-2 text-xs font-bold text-[#0E1117]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>استئناف الآن</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearPersistedRuntime();
                    setDismissedResumeBanner(true);
                  }}
                  className="min-h-[40px] cursor-pointer rounded-xl border border-white/15 bg-[#0E1117] px-3 py-2 text-xs text-[#9CA3AF]"
                >
                  تجاهل
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Top Banner with Cover Image + اليوم X + المدة • عدد التمارين */}
        <section className="mb-5 overflow-hidden rounded-3xl border border-white/10 bg-[#161B22]">
          <div className="relative h-48 w-full overflow-hidden bg-[#0E1117]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverSrc}
              alt={workout.title}
              onError={(e) => {
                const img = e.currentTarget;
                if (!img.dataset.fallbackApplied) {
                  img.dataset.fallbackApplied = "1";
                  img.src = coverFallback;
                }
              }}
              className="h-full w-full object-cover object-top"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#161B22] via-[#0E1117]/60 to-transparent" />

            <div className="absolute top-3.5 right-3.5 left-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
              <span className="font-numeric rounded-full bg-[#C8FF00] px-3 py-1 text-[#0E1117]">
                اليوم {planMeta.dayNumber}
              </span>
              <span className="rounded-full border border-white/15 bg-[#0E1117]/80 px-3 py-1 text-white backdrop-blur-sm">
                {LEVEL_LABELS[planMeta.level] ?? planMeta.level}
              </span>
            </div>

            <div className="absolute right-4 bottom-3.5 left-4 space-y-1">
              <p className="font-numeric text-xs font-extrabold text-[#C8FF00]">
                {isRestDay
                  ? "يوم راحة واستشفاء"
                  : `${previewMinutes} دقيقة • ${totalPreviewExercises} تمريناً`}
              </p>
              <h1 className="font-heading text-xl font-extrabold text-white">
                {planMeta.dayTitle || workout.title}
              </h1>
            </div>
          </div>

          <div className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#C8FF00]">
                {planMeta.title}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {isRecoveryDay && (
                  <span className="rounded-lg border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                    تعافٍ ونشاط خفيف
                  </span>
                )}
                {isAssessmentDay && (
                  <span className="rounded-lg border border-amber-400/35 bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold text-amber-300">
                    تقييم التقدم
                  </span>
                )}
                {planMeta.weekPhase && (
                  <span className="rounded-lg bg-[#0E1117] px-2.5 py-1 text-[11px] text-[#9CA3AF]">
                    {planMeta.weekPhase}
                  </span>
                )}
              </div>
            </div>
            {planMeta.goalAr && (
              <p className="text-xs leading-relaxed text-[#9CA3AF]">
                {planMeta.goalAr}
              </p>
            )}

            {!isRestDay && (
              <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#0E1117] p-3 text-center">
                <div>
                  <p className="text-[10px] text-[#9CA3AF]">التسخين</p>
                  <p className="font-numeric mt-0.5 text-sm font-bold text-white">
                    {activePlan.warmupSkipped
                      ? "متجاوز"
                      : formatTotalLabel(activePlan.warmupTotalSeconds)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#9CA3AF]">الأساسي + التهدئة</p>
                  <p className="font-numeric mt-0.5 text-sm font-bold text-white">
                    {formatTotalLabel(
                      activePlan.mainEstimatedSeconds +
                        activePlan.cooldownTotalSeconds
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#9CA3AF]">الوقت الفعلي</p>
                  <p className="font-numeric mt-0.5 text-sm font-extrabold text-[#C8FF00]">
                    {formatTotalLabel(activePlan.totalEstimatedSeconds)}
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {isRestDay ? (
          <section className="space-y-4 rounded-3xl border border-sky-400/30 bg-[#161B22] p-5 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-400/15 text-sky-300">
              <Sparkles className="h-7 w-7" />
            </div>
            <div className="space-y-2">
              <h2 className="font-heading text-lg font-extrabold text-white">
                راحة وإعادة شحن للجسم
              </h2>
              <p className="text-xs leading-relaxed text-[#9CA3AF]">
                أيام الراحة ضرورية لترميم الألياف العضلية وخسارة الدهون بشكل صحي. احرص على شرب الماء، النوم 7–8 ساعات، والمشي الخفيف إذا رغبت.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCompleteDayDirectly}
              className="flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3 text-sm font-extrabold text-[#0E1117]"
            >
              <CheckCircle2 className="h-5 w-5" />
              <span>إكمال يوم الراحة وتسجيل التقدم</span>
            </button>
          </section>
        ) : (
          <>
            {isRecoveryDay && (
              <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-xs sm:flex-row sm:items-center sm:justify-between">
                <p className="leading-relaxed text-emerald-100">
                  هذا اليوم مخصص للتعافي الخفيف وتنشيط الدورة الدموية بدون إجهاد عالٍ. يمكنك أداء الحركات التالية أو تسجيل اليوم كمكتمل.
                </p>
                <button
                  type="button"
                  onClick={handleCompleteDayDirectly}
                  className="shrink-0 cursor-pointer rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-extrabold text-[#0E1117]"
                >
                  إكمال اليوم فوراً
                </button>
              </div>
            )}

        {/* Active Restrictions & Excluded Admin-Review Alerts */}
        {activePlan.activeRestrictions.length > 0 && (
          <div className="mb-4 rounded-2xl border border-[#C8FF00]/25 bg-[#C8FF00]/5 p-4 text-xs">
            <p className="flex items-center gap-1.5 font-bold text-[#C8FF00]">
              <ShieldAlert className="h-4 w-4" />
              القيود الحركية المفعّلة في جلستك:
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {activePlan.activeRestrictions.map((r) => (
                <span
                  key={r}
                  className="rounded-lg bg-[#0E1117] px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  {RESTRICTION_LABELS[r]}
                </span>
              ))}
            </div>
          </div>
        )}

        {activePlan.needsAdminReview && (
          <div className="mb-4 rounded-2xl border border-red-500/35 bg-red-500/10 p-4 text-xs text-red-100">
            <p className="flex items-center gap-1.5 font-bold text-red-300">
              <AlertTriangle className="h-4 w-4" />
              تم استبعاد تمارين تتعارض مع قيودك دون اختراع بديل
            </p>
            <ul className="mt-2 list-disc space-y-1 pr-4 text-[11px]">
              {activePlan.excludedExercises.map((ex) => (
                <li key={ex.configId}>{ex.excludedReason}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Section 1: Warmup Preview */}
        <section className="mb-4 rounded-3xl border border-white/10 bg-[#161B22] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-[#FF6B00]" />
              <h2 className="font-heading text-sm font-bold text-white">
                1. التسخين
              </h2>
            </div>
            <span className="font-numeric rounded-lg bg-[#0E1117] px-2.5 py-1 text-[11px] font-bold text-[#FF6B00]">
              {activePlan.warmupSkipped
                ? "موقوف"
                : `${formatClock(activePlan.warmupTotalSeconds)} (${activePlan.warmupSteps.length} حركات)`}
            </span>
          </div>

          {activePlan.warmupSkipped ? (
            <p className="text-xs text-[#9CA3AF]">
              تم إيقاف مرحلة التسخين لهذه الجلسة بقرار من الإدارة.
            </p>
          ) : (
            <div className="space-y-2.5">
              {activePlan.warmupSteps.map((step, idx) => {
                const isExpanded = expandedPreviewId === step.id;
                const canSwap = Boolean(step.easierAlternativeExercise);
                return (
                  <div
                    key={step.id}
                    className="overflow-hidden rounded-2xl border border-white/10 bg-[#0E1117]"
                  >
                    <div className="flex items-center justify-between gap-2.5 p-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPreviewId(isExpanded ? null : step.id)
                        }
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-right"
                      >
                        <PreviewMediaThumb
                          src={step.signedVideoUrl}
                          alt={step.exercise.name_ar}
                        />
                        <div className="min-w-0 space-y-1">
                          <p className="truncate font-heading text-xs font-bold text-white sm:text-sm">
                            {idx + 1}. {step.exercise.name_ar}
                          </p>
                          <p className="font-numeric text-[11px] text-[#9CA3AF]">
                            {step.durationSeconds} ثانية
                            {step.substitutedFromName && (
                              <span className="mr-2 font-semibold text-[#C8FF00]">
                                • بديل عن {step.substitutedFromName}
                              </span>
                            )}
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {canSwap && (
                          <button
                            type="button"
                            onClick={() => toggleSwap(step.id)}
                            title="تبديل التمرين"
                            aria-label={`تبديل ${step.exercise.name_ar}`}
                            className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border text-xs font-bold transition ${
                              swappedMap[step.id]
                                ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                                : "border-white/15 bg-[#161B22] text-white hover:border-[#C8FF00]/50"
                            }`}
                          >
                            <ArrowLeftRight className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPreviewId(isExpanded ? null : step.id)
                          }
                          aria-label="عرض تفاصيل التمرين"
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-[#9CA3AF] hover:text-white"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="space-y-3 border-t border-white/10 p-3.5">
                        <ExerciseVideoFrame
                          src={step.signedVideoUrl}
                          title={step.exercise.name_ar}
                          instructions={
                            step.exercise.instructions_ar ||
                            step.exercise.description_ar ||
                            step.exercise.instructions
                          }
                          autoPlay={false}
                          trimStart={step.exercise.video_trim_start}
                          trimEnd={step.exercise.video_trim_end}
                          zoom={step.exercise.video_zoom}
                          offsetX={step.exercise.video_offset_x}
                          offsetY={step.exercise.video_offset_y}
                          compact
                          statusLabel="المعاينة صامتة قبل بدء الجلسة"
                        />
                        <p className="text-xs leading-relaxed text-[#9CA3AF]">
                          {step.exercise.instructions_ar ||
                            step.exercise.description_ar ||
                            step.exercise.instructions}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Main Exercises Preview */}
        <section className="mb-4 rounded-3xl border border-white/10 bg-[#161B22] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Dumbbell className="h-4 w-4 text-[#C8FF00]" />
              <h2 className="font-heading text-sm font-bold text-white">
                2. التمارين الأساسية
              </h2>
            </div>
            <span className="font-numeric rounded-lg bg-[#0E1117] px-2.5 py-1 text-[11px] font-bold text-[#C8FF00]">
              {activePlan.mainExercises.length} تمارين
            </span>
          </div>

          {activePlan.mainExercises.length === 0 ? (
            <div className="rounded-2xl bg-[#0E1117] p-4 text-center text-xs text-[#9CA3AF]">
              لا توجد تمارين متوافقة مع قيودك في هذه المدة بعد استبعاد التمارين
              المتعارضة.
            </div>
          ) : (
            <div className="space-y-2.5">
              {activePlan.mainExercises.map((item, idx) => {
                const isExpanded = expandedPreviewId === item.configId;
                const canSwap = Boolean(item.easierAlternativeExercise);
                return (
                  <div
                    key={item.configId}
                    className="overflow-hidden rounded-2xl border border-white/10 bg-[#0E1117]"
                  >
                    <div className="flex items-center justify-between gap-2.5 p-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPreviewId(
                            isExpanded ? null : item.configId
                          )
                        }
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-right"
                      >
                        <PreviewMediaThumb
                          src={item.signedVideoUrl}
                          alt={item.exercise.name_ar}
                        />
                        <div className="min-w-0 space-y-1">
                          <p className="truncate font-heading text-xs font-bold text-white sm:text-sm">
                            {idx + 1}. {item.exercise.name_ar}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                            <span className="font-numeric text-[#C8FF00]">
                              {item.sets} مجموعات ×{" "}
                              {item.repsOrSecondsLabel ||
                                (item.reps && item.reps > 0
                                  ? `${item.reps} تكرار`
                                  : `${item.workSeconds} ثانية`)}
                            </span>
                            <span>•</span>
                            <span className="font-numeric">
                              راحة {item.restBetweenSets}ث
                            </span>
                            {item.exercise.category && (
                              <>
                                <span>•</span>
                                <span>
                                  {item.exercise.category === "fat_loss"
                                    ? "حرق الدهون"
                                    : CATEGORY_LABEL_MAP[item.exercise.category] ??
                                      item.exercise.category}
                                </span>
                              </>
                            )}
                          </div>
                          {item.substitutedFromName && (
                            <p className="text-[11px] font-semibold text-[#C8FF00]">
                              بديل عن «{item.substitutedFromName}»
                            </p>
                          )}
                          {item.exercise.needs_household_item && (
                            <p className="text-[11px] text-amber-300">
                              أداة منزلية:{" "}
                              {item.exercise.household_item_note ||
                                "يتطلب أداة منزلية بسيطة"}
                            </p>
                          )}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {canSwap && (
                          <button
                            type="button"
                            onClick={() => toggleSwap(item.configId)}
                            title="تبديل التمرين"
                            aria-label={`تبديل ${item.exercise.name_ar}`}
                            className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border text-xs font-bold transition ${
                              swappedMap[item.configId]
                                ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                                : "border-white/15 bg-[#161B22] text-white hover:border-[#C8FF00]/50"
                            }`}
                          >
                            <ArrowLeftRight className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPreviewId(
                              isExpanded ? null : item.configId
                            )
                          }
                          aria-label="عرض تفاصيل التمرين"
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-[#9CA3AF] hover:text-white"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="space-y-3 border-t border-white/10 p-3.5">
                        <ExerciseVideoFrame
                          src={item.signedVideoUrl}
                          title={item.exercise.name_ar}
                          instructions={
                            item.exercise.instructions_ar ||
                            item.exercise.description_ar ||
                            item.exercise.instructions
                          }
                          autoPlay={false}
                          trimStart={item.exercise.video_trim_start}
                          trimEnd={item.exercise.video_trim_end}
                          zoom={item.exercise.video_zoom}
                          offsetX={item.exercise.video_offset_x}
                          offsetY={item.exercise.video_offset_y}
                          compact
                          statusLabel="المعاينة صامتة قبل بدء الجلسة"
                        />
                        <p className="text-xs leading-relaxed text-[#9CA3AF]">
                          {item.exercise.instructions_ar ||
                            item.exercise.description_ar ||
                            item.exercise.instructions ||
                            "حافظ على استقامة الظهر والتحكم الكامل بالحركة طوال التمرين."}
                        </p>
                        {(item.exercise.common_mistakes_ar ||
                          item.exercise.common_mistakes) && (
                          <p className="text-[11px] leading-relaxed text-amber-300/90">
                            أخطاء شائعة:{" "}
                            {item.exercise.common_mistakes_ar ||
                              item.exercise.common_mistakes}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 3: Cooldown Preview */}
        <section className="mb-6 rounded-3xl border border-white/10 bg-[#161B22] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wind className="h-4 w-4 text-sky-400" />
              <h2 className="font-heading text-sm font-bold text-white">
                3. التهدئة والإطالة
              </h2>
            </div>
            <span className="font-numeric rounded-lg bg-[#0E1117] px-2.5 py-1 text-[11px] font-bold text-sky-300">
              {activePlan.cooldownSkipped
                ? "موقوف"
                : `${formatClock(activePlan.cooldownTotalSeconds)} (${activePlan.cooldownSteps.length} حركات)`}
            </span>
          </div>

          {activePlan.cooldownSkipped ? (
            <p className="text-xs text-[#9CA3AF]">
              تم تجاوز التهدئة بقرار إداري في إعدادات هذه الجلسة.
            </p>
          ) : (
            <div className="space-y-2.5">
              {activePlan.cooldownSteps.map((step, idx) => {
                const isExpanded = expandedPreviewId === step.id;
                const canSwap = Boolean(step.easierAlternativeExercise);
                return (
                  <div
                    key={step.id}
                    className="overflow-hidden rounded-2xl border border-white/10 bg-[#0E1117]"
                  >
                    <div className="flex items-center justify-between gap-2.5 p-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPreviewId(isExpanded ? null : step.id)
                        }
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-right"
                      >
                        <PreviewMediaThumb
                          src={step.signedVideoUrl}
                          alt={step.exercise.name_ar}
                        />
                        <div className="min-w-0 space-y-1">
                          <p className="truncate font-heading text-xs font-bold text-white sm:text-sm">
                            {idx + 1}. {step.exercise.name_ar}
                          </p>
                          <p className="font-numeric text-[11px] text-[#9CA3AF]">
                            {step.durationSeconds} ثانية
                            {step.substitutedFromName && (
                              <span className="mr-2 font-semibold text-[#C8FF00]">
                                • بديل عن {step.substitutedFromName}
                              </span>
                            )}
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {canSwap && (
                          <button
                            type="button"
                            onClick={() => toggleSwap(step.id)}
                            title="تبديل التمرين"
                            aria-label={`تبديل ${step.exercise.name_ar}`}
                            className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border text-xs font-bold transition ${
                              swappedMap[step.id]
                                ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                                : "border-white/15 bg-[#161B22] text-white hover:border-[#C8FF00]/50"
                            }`}
                          >
                            <ArrowLeftRight className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPreviewId(isExpanded ? null : step.id)
                          }
                          aria-label="عرض تفاصيل التمرين"
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-[#9CA3AF] hover:text-white"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="space-y-3 border-t border-white/10 p-3.5">
                        <ExerciseVideoFrame
                          src={step.signedVideoUrl}
                          title={step.exercise.name_ar}
                          instructions={
                            step.exercise.instructions_ar ||
                            step.exercise.description_ar ||
                            step.exercise.instructions
                          }
                          autoPlay={false}
                          trimStart={step.exercise.video_trim_start}
                          trimEnd={step.exercise.video_trim_end}
                          zoom={step.exercise.video_zoom}
                          offsetX={step.exercise.video_offset_x}
                          offsetY={step.exercise.video_offset_y}
                          compact
                          statusLabel="المعاينة صامتة قبل بدء الجلسة"
                        />
                        <p className="text-xs leading-relaxed text-[#9CA3AF]">
                          {step.exercise.instructions_ar ||
                            step.exercise.description_ar ||
                            step.exercise.instructions}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Fixed Bottom Start Button (#C8FF00 «البداية») */}
        <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-white/10 bg-[#0E1117]/95 px-4 py-3 backdrop-blur-md">
          <div className="mx-auto w-full max-w-2xl">
            <button
              type="button"
              disabled={hasBlockedEmptySession}
              onClick={handleStartSession}
              className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3.5 text-base font-extrabold text-[#0E1117] shadow-[0_8px_28px_rgba(200,255,0,0.28)] transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>البداية</span>
            </button>
          </div>
        </div>
          </>
        )}
      </main>
    );
  }

  // =========================================================================
  // STAGE 2F: COMPLETED SCREEN
  // =========================================================================
  if (state.stage === "completed") {
    if (isCompleting) {
      return (
        <main className="flex min-h-dvh flex-col items-center justify-center bg-[#0E1117] px-5 text-center text-[#FFFFFF]">
          <Loader2 className="mb-4 h-12 w-12 animate-spin text-[#C8FF00]" />
          <h1 className="font-heading text-xl font-extrabold text-white">
            جاري تسجيل إنجازك...
          </h1>
          <p className="mt-2 text-xs text-[#9CA3AF]">
            نحسب نقاط XP ونحدّث سلسلتك اليومية في HomeGym.
          </p>
        </main>
      );
    }

    if (completionError) {
      return (
        <main className="flex min-h-dvh flex-col items-center justify-center bg-[#0E1117] px-5 text-center text-[#FFFFFF]">
          <div className="w-full max-w-md space-y-5 rounded-3xl border border-red-500/30 bg-[#1A1F29] p-6">
            <AlertCircle className="mx-auto h-10 w-10 text-red-400" />
            <h1 className="font-heading text-lg font-extrabold text-white">
              لم يكتمل حفظ الجلسة
            </h1>
            <p className="text-xs leading-relaxed text-[#9CA3AF]">
              {completionError}
            </p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => void triggerCompleteWorkout(state.duration)}
                className="flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3 text-sm font-bold text-[#0E1117]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>إعادة المحاولة</span>
              </button>
              <Link
                href="/dashboard"
                className="flex min-h-[46px] w-full items-center justify-center rounded-2xl border border-white/15 bg-[#0E1117] px-5 py-2.5 text-xs font-semibold text-white"
              >
                العودة للوحة اليوم
              </Link>
            </div>
          </div>
        </main>
      );
    }

    if (completionResult) {
      return (
        <main className="flex min-h-dvh flex-col items-center justify-center bg-[#0E1117] px-5 py-8 text-[#FFFFFF]">
          <div className="w-full max-w-md space-y-6 rounded-3xl border border-[#C8FF00]/30 bg-[#1A1F29] p-6 text-center shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[#C8FF00] text-[#0E1117]">
              <Trophy className="h-10 w-10" />
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-bold text-[#C8FF00]">
                اكتملت الجلسة بنجاح!
              </p>
              <h1 className="font-heading text-2xl font-extrabold text-white">
                عاش يا بطل! استمرارك يصنع الفرق
              </h1>
              <p className="text-xs text-[#9CA3AF]">
                {workout.title} ({state.duration} دقيقة)
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-[#0E1117] p-3.5">
                <Zap className="mx-auto mb-1.5 h-5 w-5 text-[#C8FF00]" />
                <p className="font-numeric text-xl font-extrabold text-[#C8FF00]">
                  +{completionResult.xp_earned}
                </p>
                <p className="mt-0.5 text-[11px] text-[#9CA3AF]">نقاط XP</p>
              </div>

              <div className="rounded-2xl bg-[#0E1117] p-3.5">
                <Flame className="mx-auto mb-1.5 h-5 w-5 text-[#FF6B00]" />
                <p className="font-numeric text-xl font-extrabold text-white">
                  {completionResult.current_streak}
                </p>
                <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                  السلسلة اليومية
                </p>
              </div>

              <div className="rounded-2xl bg-[#0E1117] p-3.5">
                <Clock className="mx-auto mb-1.5 h-5 w-5 text-[#C8FF00]" />
                <p className="font-numeric text-xl font-extrabold text-white">
                  {state.duration}
                </p>
                <p className="mt-0.5 text-[11px] text-[#9CA3AF]">دقيقة</p>
              </div>
            </div>

            {state.extraRestAddedSeconds > 0 && (
              <p className="text-[11px] text-[#9CA3AF]">
                وقت الراحة الإضافي في هذه الجلسة: +{state.extraRestAddedSeconds} ث
              </p>
            )}

            <div className="rounded-2xl border border-white/10 bg-[#0E1117] px-4 py-3 text-xs text-[#9CA3AF]">
              إجمالي نقاطك الآن:{" "}
              <span className="font-numeric font-bold text-white">
                {completionResult.total_xp} XP
              </span>{" "}
              • تقدّمت إلى{" "}
              <span className="font-numeric font-bold text-[#C8FF00]">
                اليوم {completionResult.current_day}
              </span>
            </div>

            {completionResult.unlocked_achievements &&
              completionResult.unlocked_achievements.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 p-3.5 text-right">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[#C8FF00]">
                    <Award className="h-4 w-4" />
                    إنجازات جديدة مفتوحة!
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {completionResult.unlocked_achievements.map((ach) => (
                      <span
                        key={ach.id}
                        className="rounded-lg bg-[#0E1117] px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        {ach.title} (+{ach.xp_reward} XP)
                      </span>
                    ))}
                  </div>
                </div>
              )}

            <button
              type="button"
              onClick={() => {
                router.push("/dashboard");
                router.refresh();
              }}
              className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3.5 text-base font-bold text-[#0E1117] shadow-[0_8px_28px_rgba(200,255,0,0.22)] transition-transform active:scale-[0.98]"
            >
              <span>العودة للرئيسية</span>
              <ArrowRight className="h-5 w-5 rotate-180" />
            </button>
          </div>
        </main>
      );
    }
  }

  // =========================================================================
  // STAGE 2: ACTIVE MULTI-STAGE PLAYER (ONE MOVEMENT AT A TIME)
  // =========================================================================
  const currentWarmup = activePlan.warmupSteps[state.warmupIndex] ?? null;
  const currentExercise: ResolvedExerciseItem | null =
    activePlan.mainExercises[state.exerciseIndex] ?? null;
  const nextExercise: ResolvedExerciseItem | null =
    activePlan.mainExercises[state.exerciseIndex + 1] ?? null;
  const currentCooldown =
    activePlan.cooldownSteps[state.cooldownIndex] ?? null;

  const activeRestLabel = state.restDurationSeconds ?? defaultRestSeconds;
  let stageBadge = "";
  if (state.stage === "prep") stageBadge = "استعد للبدء";
  else if (state.stage === "warmup") stageBadge = "المرحلة 1 • الإحماء";
  else if (state.stage === "exercise") stageBadge = "المرحلة 2 • التمرين الأساسي";
  else if (state.stage === "set_rest") stageBadge = `راحة — ${activeRestLabel} ثانية`;
  else if (state.stage === "exercise_rest") stageBadge = `راحة — ${activeRestLabel} ثانية`;
  else if (state.stage === "cooldown") stageBadge = "المرحلة 3 • التهدئة والإطالة";

  // Resolve current focused media and titles
  const activeVideoProps = (() => {
    if (state.stage === "warmup" && currentWarmup) {
      return {
        src: currentWarmup.signedVideoUrl,
        title: currentWarmup.exercise.name_ar,
        trimStart: currentWarmup.exercise.video_trim_start,
        trimEnd: currentWarmup.exercise.video_trim_end,
        zoom: currentWarmup.exercise.video_zoom,
        offsetX: currentWarmup.exercise.video_offset_x,
        offsetY: currentWarmup.exercise.video_offset_y,
        exercise: currentWarmup.exercise,
      };
    }
    if (state.stage === "exercise" && currentExercise) {
      return {
        src: currentExercise.signedVideoUrl,
        title: currentExercise.exercise.name_ar,
        trimStart: currentExercise.exercise.video_trim_start,
        trimEnd: currentExercise.exercise.video_trim_end,
        zoom: currentExercise.exercise.video_zoom,
        offsetX: currentExercise.exercise.video_offset_x,
        offsetY: currentExercise.exercise.video_offset_y,
        exercise: currentExercise.exercise,
      };
    }
    if (state.stage === "cooldown" && currentCooldown) {
      return {
        src: currentCooldown.signedVideoUrl,
        title: currentCooldown.exercise.name_ar,
        trimStart: currentCooldown.exercise.video_trim_start,
        trimEnd: currentCooldown.exercise.video_trim_end,
        zoom: currentCooldown.exercise.video_zoom,
        offsetX: currentCooldown.exercise.video_offset_x,
        offsetY: currentCooldown.exercise.video_offset_y,
        exercise: currentCooldown.exercise,
      };
    }
    return null;
  })();

  const upcomingRestTarget = (() => {
    if (state.stage === "set_rest" && currentExercise) {
      return {
        key: `set-${currentExercise.configId}-${state.setIndex + 2}`,
        exercise: currentExercise.exercise,
        signedVideoUrl: currentExercise.signedVideoUrl,
        badgeLabel: `المجموعة القادمة: ${state.setIndex + 2} من ${currentExercise.sets}`,
        detailLabel:
          currentExercise.reps && currentExercise.reps > 0
            ? `${currentExercise.sets} مجموعات × ${currentExercise.reps} تكرار`
            : `${currentExercise.sets} مجموعات × ${currentExercise.workSeconds} ثانية`,
      };
    }

    if (state.stage === "exercise_rest") {
      const targetStage = state.restNextStage ?? "exercise";
      const targetIndex =
        state.restNextIndex !== undefined
          ? state.restNextIndex
          : state.exerciseIndex + 1;

      if (targetStage === "warmup") {
        const wStep = activePlan.warmupSteps[targetIndex];
        if (wStep) {
          return {
            key: `wu-${wStep.id}`,
            exercise: wStep.exercise,
            signedVideoUrl: wStep.signedVideoUrl,
            badgeLabel: "التالي • التسخين",
            detailLabel: `${wStep.durationSeconds} ثانية`,
          };
        }
      }

      if (targetStage === "cooldown") {
        const cStep = activePlan.cooldownSteps[targetIndex];
        if (cStep) {
          return {
            key: `cd-${cStep.id}`,
            exercise: cStep.exercise,
            signedVideoUrl: cStep.signedVideoUrl,
            badgeLabel: "التالي • التهدئة والإطالة",
            detailLabel: `${cStep.durationSeconds} ثانية`,
          };
        }
      }

      const mItem = activePlan.mainExercises[targetIndex] ?? nextExercise;
      if (mItem) {
        return {
          key: `ex-${mItem.configId}`,
          exercise: mItem.exercise,
          signedVideoUrl: mItem.signedVideoUrl,
          badgeLabel: "التالي • التمرين الأساسي",
          detailLabel:
            mItem.reps && mItem.reps > 0
              ? `${mItem.sets} مجموعات × ${mItem.reps} تكرار`
              : `${mItem.sets} مجموعات × ${mItem.workSeconds} ثانية`,
        };
      }
    }

    return null;
  })();

  const nextPreviewTitle = (() => {
    if (state.stage === "warmup") {
      const restSec = Math.max(
        5,
        currentWarmup?.restSeconds ?? defaultRestSeconds
      );
      const nextW = activePlan.warmupSteps[state.warmupIndex + 1];
      if (nextW) return `القادم: راحة ${restSec} ثانية ثم ${nextW.exercise.name_ar}`;
      const firstEx = activePlan.mainExercises[0];
      if (firstEx) {
        return `القادم: راحة ${restSec} ثانية ثم ${firstEx.exercise.name_ar}`;
      }
      const firstCd = activePlan.cooldownSteps[0];
      return firstCd
        ? `القادم: راحة ${restSec} ثانية ثم ${firstCd.exercise.name_ar}`
        : "الخطوة الأخيرة: إنهاء الجلسة";
    }
    if (state.stage === "exercise" && currentExercise) {
      const setRestSec = Math.max(
        5,
        currentExercise.restBetweenSets || defaultRestSeconds
      );
      const exRestSec = Math.max(
        5,
        currentExercise.restAfterExercise || setRestSec
      );
      if (state.setIndex + 1 < currentExercise.sets) {
        return `القادم: راحة ${setRestSec} ثانية ثم المجموعة ${state.setIndex + 2}`;
      }
      if (nextExercise) {
        return `القادم: راحة ${exRestSec} ثانية ثم ${nextExercise.exercise.name_ar}`;
      }
      const firstCd = activePlan.cooldownSteps[0];
      return firstCd
        ? `القادم: راحة ${exRestSec} ثانية ثم التهدئة (${firstCd.exercise.name_ar})`
        : "الخطوة الأخيرة: إنهاء الجلسة";
    }
    if (state.stage === "cooldown") {
      const restSec = Math.max(
        5,
        currentCooldown?.restSeconds ?? defaultRestSeconds
      );
      const nextCd = activePlan.cooldownSteps[state.cooldownIndex + 1];
      return nextCd
        ? `القادم: راحة ${restSec} ثانية ثم ${nextCd.exercise.name_ar}`
        : "الخطوة الأخيرة: إنهاء الجلسة وتسجيل النقاط";
    }
    return null;
  })();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between overflow-x-hidden bg-[#0E1117] px-4 pb-6 pt-4 text-[#FFFFFF]">
      {/* Header + Progress Bar */}
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowExitConfirm(true)}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#1A1F29] text-[#9CA3AF] hover:text-white"
            aria-label="خروج من التمرين"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="min-w-0 text-center">
            <p className="truncate font-heading text-xs font-bold text-[#C8FF00]">
              {stageBadge}
            </p>
            <p className="truncate text-[11px] text-[#9CA3AF]">
              {workout.title}
            </p>
          </div>

          <button
            type="button"
            onClick={() => updateRuntime((p) => ({ ...p, mode: "preview", isPaused: true }))}
            className="cursor-pointer rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-2 text-[11px] font-semibold text-[#9CA3AF] hover:text-white"
          >
            نظرة عامة
          </button>
        </div>

        {/* Overall Session Progress Bar */}
        <div className="space-y-1">
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#1A1F29]">
            <div
              className="h-full rounded-full bg-[#C8FF00] transition-all duration-300"
              style={{ width: `${sessionProgressPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
            <span>التقدم العام</span>
            <span className="font-numeric font-bold text-white">
              {sessionProgressPercent}%
            </span>
          </div>
        </div>
      </header>

      {/* Main Active Stage Card (ONLY ONE MOVEMENT OR REST AT A TIME) */}
      <section className="my-4 flex flex-1 flex-col justify-center space-y-4">
        {state.stage === "prep" ? (
          <div className="space-y-5 rounded-3xl border border-[#C8FF00]/35 bg-[#1A1F29] p-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#C8FF00]/15 text-[#C8FF00]">
              <Zap className="h-7 w-7" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-[#C8FF00]">عدّ الاستعداد قبل الانطلاق</p>
              <h1 className="font-heading text-2xl font-extrabold text-white">
                استعد للبدء!
              </h1>
            </div>
            <p className="font-numeric text-6xl font-extrabold tracking-tight text-[#C8FF00]">
              {formatClock(state.secondsLeft)}
            </p>
            <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs">
              <p className="text-[#9CA3AF]">الحركة الأولى:</p>
              <p className="mt-1 font-heading text-sm font-bold text-white">
                {activePlan.warmupSteps[0]?.exercise.name_ar ??
                  activePlan.mainExercises[0]?.exercise.name_ar ??
                  "بداية التمرين"}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCompleteCurrentSet}
              className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3 text-sm font-extrabold text-[#0E1117]"
            >
              <SkipForward className="h-4 w-4" />
              <span>تخطي العدّ والبدء الآن</span>
            </button>
          </div>
        ) : activeVideoProps ? (
          <div className="space-y-4">
            {/* Muted Looping Video Frame */}
            <ExerciseVideoFrame
              key={`active-${state.stage}-${activeVideoProps.exercise.id}`}
              src={activeVideoProps.src}
              title={activeVideoProps.title}
              instructions={
                activeVideoProps.exercise.instructions_ar ||
                activeVideoProps.exercise.description_ar ||
                activeVideoProps.exercise.instructions
              }
              autoPlay={!state.isPaused}
              trimStart={activeVideoProps.trimStart}
              trimEnd={activeVideoProps.trimEnd}
              zoom={activeVideoProps.zoom}
              offsetX={activeVideoProps.offsetX}
              offsetY={activeVideoProps.offsetY}
              statusLabel="اتبع الخطوات والأداء الصحيح حتى يكتمل التمرين"
            />

            {/* Title + Set/Stage Counter */}
            <div className="rounded-3xl border border-white/10 bg-[#161B22] p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <h1 className="font-heading text-xl font-extrabold text-white">
                    {activeVideoProps.exercise.name_ar}
                  </h1>
                  {state.stage === "exercise" && currentExercise && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-numeric rounded-lg bg-[#C8FF00] px-2.5 py-0.5 text-xs font-extrabold text-[#0E1117]">
                        المجموعة {state.setIndex + 1} من {currentExercise.sets}
                      </span>
                      {currentExercise.reps && currentExercise.reps > 0 ? (
                        <span className="font-numeric rounded-lg bg-[#0E1117] px-2.5 py-0.5 text-xs font-bold text-white">
                          الهدف:{" "}
                          {currentExercise.repsOrSecondsLabel ||
                            `${currentExercise.reps} تكرار`}
                        </span>
                      ) : (
                        <span className="font-numeric rounded-lg bg-[#0E1117] px-2.5 py-0.5 text-xs font-bold text-[#C8FF00]">
                          بالوقت: {formatClock(state.secondsLeft)}
                        </span>
                      )}
                    </div>
                  )}

                  {(state.stage === "warmup" || state.stage === "cooldown") && (
                    <p className="font-numeric text-sm font-extrabold text-[#C8FF00]">
                      {formatClock(state.secondsLeft)}
                    </p>
                  )}
                </div>

                {/* Big Numeric Timer when timed */}
                {state.isTimedStage && (
                  <div className="rounded-2xl border border-[#C8FF00]/30 bg-[#0E1117] px-4 py-2 text-center">
                    <p className="font-numeric text-2xl font-extrabold text-[#C8FF00]">
                      {formatClock(state.secondsLeft)}
                    </p>
                  </div>
                )}
              </div>

              {activeVideoProps.exercise.needs_household_item && (
                <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200">
                  أداة منزلية:{" "}
                  {activeVideoProps.exercise.household_item_note ||
                    "استخدم منشفة أو سطحاً آمناً كما في الإرشادات."}
                </div>
              )}

              <p className="mt-3 text-xs leading-relaxed text-[#9CA3AF]">
                {activeVideoProps.exercise.instructions_ar ||
                  activeVideoProps.exercise.description_ar ||
                  activeVideoProps.exercise.instructions ||
                  "تحكّم في التنفس وثبّت الجذع أثناء الحركة."}
              </p>

              {/* Expandable Steps & Common Mistakes */}
              {((activeVideoProps.exercise.execution_steps?.length ?? 0) > 0 ||
                activeVideoProps.exercise.common_mistakes_ar ||
                activeVideoProps.exercise.common_mistakes) && (
                <div className="mt-3 border-t border-white/10 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setShowStepsDrawer((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between text-xs font-bold text-[#C8FF00]"
                  >
                    <span className="flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5" />
                      خطوات التنفيذ والأخطاء الشائعة
                    </span>
                    {showStepsDrawer ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>

                  {showStepsDrawer && (
                    <div className="mt-2.5 space-y-2 text-[11px] leading-relaxed text-[#9CA3AF]">
                      {activeVideoProps.exercise.execution_steps &&
                        activeVideoProps.exercise.execution_steps.length > 0 && (
                          <div>
                            <p className="font-bold text-white">خطوات الأداء:</p>
                            <ol className="list-decimal space-y-1 pr-4">
                              {activeVideoProps.exercise.execution_steps.map(
                                (step, idx) => (
                                  <li key={idx}>{step}</li>
                                )
                              )}
                            </ol>
                          </div>
                        )}
                      {(activeVideoProps.exercise.common_mistakes_ar ||
                        activeVideoProps.exercise.common_mistakes) && (
                        <div>
                          <p className="font-bold text-[#FF6B00]">
                            أخطاء شائعة تجنبها:
                          </p>
                          <p className="whitespace-pre-line">
                            {activeVideoProps.exercise.common_mistakes_ar ||
                              activeVideoProps.exercise.common_mistakes}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* SET REST OR EXERCISE REST SCREEN WITH NEXT EXERCISE PREVIEW */
          <div className="space-y-4">
            <div className="space-y-4 rounded-3xl border border-[#C8FF00]/25 bg-[#161B22] p-5 text-center">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C8FF00]">
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {state.stage === "set_rest"
                      ? `راحة بين المجموعات — ${activeRestLabel} ثانية`
                      : `راحة — ${activeRestLabel} ثانية`}
                  </span>
                </span>
                {state.isPaused && (
                  <span className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                    متوقف مؤقتاً
                  </span>
                )}
              </div>

              <div>
                <p className="font-numeric text-5xl font-extrabold tracking-tight text-white">
                  {formatClock(state.secondsLeft)}
                </p>
                <p className="mt-1 text-xs text-[#9CA3AF]">
                  التقط أنفاسك واستعد للأداء الصحيح
                </p>
              </div>

              {/* Session-only +15s Rest Adjustment */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleAddExtraRest15}
                  className="flex min-h-[46px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-[#C8FF00]/40 bg-[#0E1117] px-4 py-2.5 text-xs font-bold text-[#C8FF00] transition-colors hover:bg-[#C8FF00]/10"
                >
                  <Plus className="h-4 w-4" />
                  <span>+15 ثانية</span>
                </button>

                <button
                  type="button"
                  onClick={handleSkipCurrentRest}
                  className="flex min-h-[46px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-[#C8FF00] px-4 py-2.5 text-xs font-extrabold text-[#0E1117]"
                >
                  <SkipForward className="h-4 w-4" />
                  <span>تخطي الراحة</span>
                </button>
              </div>
            </div>

            {/* Next Exercise Preview Card During Rest */}
            {upcomingRestTarget && (
              <div className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 text-right">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8FF00]/15 px-3 py-1 text-xs font-bold text-[#C8FF00]">
                    <Dumbbell className="h-3.5 w-3.5" />
                    <span>استعد للتمرين التالي</span>
                  </span>

                  <span className="font-numeric rounded-xl bg-[#0E1117] px-2.5 py-1 text-[11px] font-bold text-white">
                    {upcomingRestTarget.badgeLabel}
                  </span>
                </div>

                <div className="space-y-1">
                  <h2 className="font-heading text-lg font-extrabold text-white">
                    {upcomingRestTarget.exercise.name_ar}
                  </h2>
                  <p className="font-numeric text-xs font-semibold text-[#C8FF00]">
                    {upcomingRestTarget.detailLabel}
                  </p>
                </div>

                {/* Silent Looping Preview Video ONLY if approved video URL exists; otherwise text instructions only (no dummy image/video) */}
                {Boolean(upcomingRestTarget.signedVideoUrl?.trim()) && (
                  <ExerciseVideoFrame
                    key={`rest-${state.stage}-${upcomingRestTarget.key}`}
                    src={upcomingRestTarget.signedVideoUrl}
                    title={upcomingRestTarget.exercise.name_ar}
                    autoPlay={!state.isPaused}
                    trimStart={upcomingRestTarget.exercise.video_trim_start}
                    trimEnd={upcomingRestTarget.exercise.video_trim_end}
                    zoom={upcomingRestTarget.exercise.video_zoom}
                    offsetX={upcomingRestTarget.exercise.video_offset_x}
                    offsetY={upcomingRestTarget.exercise.video_offset_y}
                    compact
                  />
                )}

                <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs leading-relaxed text-[#9CA3AF]">
                  <p className="font-bold text-white">طريقة الأداء المختصرة:</p>
                  <p>
                    {upcomingRestTarget.exercise.instructions_ar ||
                      upcomingRestTarget.exercise.description_ar ||
                      upcomingRestTarget.exercise.instructions ||
                      "حافظ على استقامة الجذع والتنفس المنتظم والتحكم في الحركة."}
                  </p>
                  {upcomingRestTarget.exercise.execution_steps &&
                    upcomingRestTarget.exercise.execution_steps.length > 0 && (
                      <ol className="list-decimal space-y-1 pr-4 pt-1 text-[11px] text-[#9CA3AF]">
                        {upcomingRestTarget.exercise.execution_steps
                          .slice(0, 3)
                          .map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                      </ol>
                    )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Next Step Bar */}
        {nextPreviewTitle && (
          <div className="rounded-2xl border border-white/10 bg-[#1A1F29] px-4 py-3 text-xs text-[#9CA3AF]">
            {nextPreviewTitle}
          </div>
        )}
      </section>

      {/* Bottom Controls */}
      <footer className="space-y-2.5">
        {(state.stage === "warmup" ||
          state.stage === "exercise" ||
          state.stage === "cooldown") && (
          <button
            type="button"
            onClick={handleCompleteCurrentSet}
            className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3.5 text-sm font-extrabold text-[#0E1117] shadow-[0_8px_24px_rgba(200,255,0,0.22)] transition-transform active:scale-[0.98]"
          >
            <Check className="h-5 w-5" />
            <span>
              {state.stage === "exercise"
                ? currentExercise &&
                  state.setIndex + 1 === currentExercise.sets
                  ? "إنهاء التمرين الحالي"
                  : "إتمام المجموعة"
                : "إكمال الخطوة والانتقال للتالي"}
            </span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          {state.isTimedStage ? (
            <button
              type="button"
              onClick={() =>
                updateRuntime((p) => ({ ...p, isPaused: !p.isPaused }))
              }
              className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#1A1F29] px-4 py-3 text-xs font-bold text-white"
            >
              {state.isPaused ? (
                <>
                  <Play className="h-4 w-4 text-[#C8FF00]" />
                  <span>استئناف</span>
                </>
              ) : (
                <>
                  <Pause className="h-4 w-4 text-[#C8FF00]" />
                  <span>إيقاف مؤقت</span>
                </>
              )}
            </button>
          ) : (
            <div className="flex min-h-[48px] items-center justify-center rounded-2xl border border-white/10 bg-[#1A1F29] px-3 text-[11px] text-[#9CA3AF]">
              أكمل التكرارات واضغط إتمام المجموعة
            </div>
          )}

          {state.stage === "exercise" ? (
            <button
              type="button"
              onClick={() => setShowSkipExerciseConfirm(true)}
              className="flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-[#1A1F29] px-4 py-3 text-xs font-bold text-[#9CA3AF] hover:text-white"
            >
              <SkipForward className="h-4 w-4" />
              <span>الانتقال إلى التمرين التالي</span>
            </button>
          ) : state.stage === "warmup" || state.stage === "cooldown" ? (
            <button
              type="button"
              onClick={handleCompleteCurrentSet}
              className="flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-[#1A1F29] px-4 py-3 text-xs font-bold text-[#9CA3AF] hover:text-white"
            >
              <SkipForward className="h-4 w-4" />
              <span>تخطي الحركة</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowExitConfirm(true)}
              className="flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-[#1A1F29] px-4 py-3 text-xs font-bold text-[#9CA3AF] hover:text-white"
            >
              <X className="h-4 w-4" />
              <span>إيقاف الجلسة</span>
            </button>
          )}
        </div>
      </footer>

      {/* Confirm Skip Whole Exercise Modal */}
      {showSkipExerciseConfirm && currentExercise && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-6">
            <h2 className="font-heading text-lg font-extrabold text-white">
              تخطي «{currentExercise.exercise.name_ar}»؟
            </h2>
            <p className="text-xs leading-relaxed text-[#9CA3AF]">
              سيتم تجاوز المجموعات المتبقية من هذا التمرين والانتقال مباشرة إلى
              التمرين التالي.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShowSkipExerciseConfirm(false)}
                className="min-h-[46px] cursor-pointer rounded-2xl border border-white/15 bg-[#0E1117] text-xs font-bold text-white"
              >
                متابعة التمرين
              </button>
              <button
                type="button"
                onClick={handleConfirmSkipWholeExercise}
                className="min-h-[46px] cursor-pointer rounded-2xl bg-[#C8FF00] text-xs font-extrabold text-[#0E1117]"
              >
                نعم، انتقل للتالي
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Exit Modal */}
      {showExitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-6">
            <div className="flex items-center gap-2 text-[#FF6B00]">
              <CheckCircle2 className="h-5 w-5" />
              <h2 className="font-heading text-lg font-extrabold text-white">
                الخروج من الجلسة؟
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-[#9CA3AF]">
              لن تُحتسب الجلسة مكتملة أو تُضاف نقاط XP قبل الوصول للنهاية. يمكنك
              حفظ موضعك والعودة لاحقاً أو الخروج النهائي.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="min-h-[46px] w-full cursor-pointer rounded-2xl bg-[#C8FF00] text-xs font-extrabold text-[#0E1117]"
              >
                متابعة الجلسة
              </button>
              <button
                type="button"
                onClick={() => {
                  persistRuntime({ ...state, isPaused: true });
                  router.push("/dashboard");
                }}
                className="min-h-[46px] w-full cursor-pointer rounded-2xl border border-white/15 bg-[#0E1117] text-xs font-bold text-white"
              >
                حفظ التقدم والخروج للوحة اليوم
              </button>
              <button
                type="button"
                onClick={() => {
                  clearPersistedRuntime();
                  router.push("/dashboard");
                }}
                className="min-h-[44px] w-full cursor-pointer rounded-2xl text-xs font-semibold text-red-400"
              >
                إلغاء الجلسة نهائياً والخروج
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
