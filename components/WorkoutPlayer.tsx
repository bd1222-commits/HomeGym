"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Dumbbell,
  Flame,
  Loader2,
  Pause,
  Play,
  ShieldAlert,
  SkipForward,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { CompleteWorkoutResult, Exercise, Workout } from "@/types/database";

interface WorkoutPlayerProps {
  workout: Workout;
  exercises: Exercise[];
}

type TimerPhase = "work" | "rest";

interface TimerState {
  index: number;
  phase: TimerPhase;
  secondsLeft: number;
}

function getMediaKind(mediaUrl: string | null): "video" | "image" | "none" {
  if (!mediaUrl) return "none";
  const trimmed = mediaUrl.trim();
  if (!trimmed) return "none";

  let pathname = trimmed;
  try {
    pathname = new URL(trimmed).pathname;
  } catch {
    pathname = trimmed.split(/[?#]/)[0] ?? trimmed;
  }

  const lower = pathname.toLowerCase();
  if (lower.endsWith(".mp4") || lower.endsWith(".webm")) {
    return "video";
  }
  return "image";
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function WorkoutPlayer({ workout, exercises }: WorkoutPlayerProps) {
  const router = useRouter();
  const completionLockRef = useRef(false);

  const [timer, setTimer] = useState<TimerState>(() => ({
    index: 0,
    phase: "work",
    secondsLeft: exercises[0]?.work_seconds ?? 30,
  }));
  const [isPaused, setIsPaused] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [failedMediaIds, setFailedMediaIds] = useState<Record<string, boolean>>({});
  const [isCompleting, setIsCompleting] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [completionResult, setCompletionResult] =
    useState<CompleteWorkoutResult | null>(null);

  const finishWorkout = useCallback(async () => {
    if (completionLockRef.current) return;
    completionLockRef.current = true;
    setIsCompleting(true);
    setCompletionError(null);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("complete_workout", {
        p_workout_id: workout.id,
        p_duration_minutes: workout.duration_minutes,
      });

      if (error || !data) {
        completionLockRef.current = false;
        setIsCompleting(false);
        setCompletionError(
          "تعذّر حفظ نتيجة التمرين الآن. تحقق من اتصالك وحاول مجدداً."
        );
        return;
      }

      setCompletionResult(data as CompleteWorkoutResult);
      setIsCompleting(false);
    } catch {
      completionLockRef.current = false;
      setIsCompleting(false);
      setCompletionError("حدث خطأ أثناء حفظ التمرين. حاول مرة أخرى.");
    }
  }, [workout.duration_minutes, workout.id]);

  const advanceNextStep = useCallback(
    (current: TimerState): TimerState | null => {
      const currentExercise = exercises[current.index];
      if (!currentExercise) return null;

      if (current.phase === "work") {
        if (current.index >= exercises.length - 1) {
          return null;
        }
        if (currentExercise.rest_seconds > 0) {
          return {
            index: current.index,
            phase: "rest",
            secondsLeft: currentExercise.rest_seconds,
          };
        }
        const nextEx = exercises[current.index + 1];
        return {
          index: current.index + 1,
          phase: "work",
          secondsLeft: nextEx.work_seconds,
        };
      }

      // From rest -> next exercise work
      const nextEx = exercises[current.index + 1];
      if (!nextEx) return null;
      return {
        index: current.index + 1,
        phase: "work",
        secondsLeft: nextEx.work_seconds,
      };
    },
    [exercises]
  );

  useEffect(() => {
    if (
      isPaused ||
      showExitConfirm ||
      isCompleting ||
      completionResult ||
      completionError
    ) {
      return;
    }

    const interval = setInterval(() => {
      setTimer((prev) => {
        if (prev.secondsLeft > 1) {
          return { ...prev, secondsLeft: prev.secondsLeft - 1 };
        }
        const next = advanceNextStep(prev);
        if (!next) {
          queueMicrotask(() => {
            void finishWorkout();
          });
          return { ...prev, secondsLeft: 0 };
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [
    advanceNextStep,
    completionError,
    completionResult,
    finishWorkout,
    isCompleting,
    isPaused,
    showExitConfirm,
  ]);

  const handleSkip = () => {
    const next = advanceNextStep(timer);
    if (!next) {
      void finishWorkout();
      return;
    }
    setTimer(next);
  };

  const currentExercise = exercises[timer.index];
  const nextExercise = exercises[timer.index + 1] ?? null;

  const currentDuration = useMemo(() => {
    if (!currentExercise) return 1;
    return timer.phase === "work"
      ? Math.max(1, currentExercise.work_seconds)
      : Math.max(1, currentExercise.rest_seconds);
  }, [currentExercise, timer.phase]);

  const ringProgress = Math.min(
    1,
    Math.max(0, (currentDuration - timer.secondsLeft) / currentDuration)
  );
  const ringRadius = 54;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference * (1 - ringProgress);

  const overallProgress = Math.round(
    ((timer.index + (timer.phase === "rest" ? 0.5 : 0)) /
      Math.max(1, exercises.length)) *
      100
  );

  // Completion Screen
  if (completionResult) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-[#0E1117] px-5 py-8 text-[#FFFFFF]">
        <div className="w-full max-w-md space-y-6 rounded-3xl border border-[#C8FF00]/30 bg-[#1A1F29] p-6 text-center shadow-[0_16px_48px_rgba(0,0,0,0.45)]">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-[#C8FF00]/15 text-[#C8FF00]">
            <Trophy className="h-10 w-10" />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C8FF00] px-3.5 py-1 text-xs font-bold text-[#0E1117]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>أتممت تمرين اليوم بنجاح!</span>
            </span>
            <h1 className="font-heading text-2xl font-extrabold text-white">
              عاش يا بطل! استمرارك يصنع الفرق
            </h1>
            <p className="text-xs text-[#9CA3AF]">{workout.title}</p>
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
              <p className="mt-0.5 text-[11px] text-[#9CA3AF]">السلسلة اليومية</p>
            </div>

            <div className="rounded-2xl bg-[#0E1117] p-3.5">
              <Clock className="mx-auto mb-1.5 h-5 w-5 text-[#C8FF00]" />
              <p className="font-numeric text-xl font-extrabold text-white">
                {workout.duration_minutes}
              </p>
              <p className="mt-0.5 text-[11px] text-[#9CA3AF]">دقيقة</p>
            </div>
          </div>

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

  const mediaUrl = currentExercise?.media_url?.trim() || null;
  const mediaKind =
    currentExercise && !failedMediaIds[currentExercise.id]
      ? getMediaKind(mediaUrl)
      : "none";

  return (
    <main className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-between px-5 py-5 sm:px-6 sm:py-6">
        {/* Top Bar & Overall Progress */}
        <div className="space-y-4">
          <header className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowExitConfirm(true)}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] transition-colors hover:text-white"
            >
              <X className="h-4 w-4" />
              <span>خروج</span>
            </button>

            <div className="text-center">
              <p className="line-clamp-1 text-xs font-semibold text-white">
                {workout.title}
              </p>
              <p className="font-numeric text-[11px] text-[#9CA3AF]">
                تمرين {timer.index + 1} من {exercises.length}
              </p>
            </div>

            <span
              className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                timer.phase === "work"
                  ? "bg-[#C8FF00] text-[#0E1117]"
                  : "border border-white/15 bg-[#1A1F29] text-white"
              }`}
            >
              {timer.phase === "work" ? "تمرين" : "راحة"}
            </span>
          </header>

          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[#1A1F29]"
            role="progressbar"
            aria-valuenow={overallProgress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-[#C8FF00] transition-all duration-300"
              style={{ width: `${Math.max(5, overallProgress)}%` }}
            />
          </div>
        </div>

        {/* Center Media + Timer + Exercise Details */}
        <div className="my-5 space-y-5">
          {/* Cloudflare R2 Media Renderer */}
          {currentExercise && (
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#1A1F29]">
              {mediaKind === "video" && mediaUrl ? (
                <video
                  key={currentExercise.id}
                  src={mediaUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  onError={() =>
                    setFailedMediaIds((prev) => ({
                      ...prev,
                      [currentExercise.id]: true,
                    }))
                  }
                  className="aspect-video w-full rounded-2xl bg-[#0E1117] object-cover"
                />
              ) : mediaKind === "image" && mediaUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={currentExercise.id}
                  src={mediaUrl}
                  alt={currentExercise.name_ar}
                  onError={() =>
                    setFailedMediaIds((prev) => ({
                      ...prev,
                      [currentExercise.id]: true,
                    }))
                  }
                  className="aspect-video w-full rounded-2xl bg-[#0E1117] object-cover"
                />
              ) : (
                <div className="relative flex aspect-video w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#1A1F29] via-[#131720] to-[#0E1117] p-6 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#C8FF00]/30 bg-[#0E1117] text-[#C8FF00]">
                    <Dumbbell className="h-7 w-7" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold text-[#C8FF00]">
                      {timer.phase === "work" ? "نفّذ الحركة بتركيز" : "استعد للتمرين التالي"}
                    </p>
                    <p className="font-heading text-lg font-bold text-white">
                      {timer.phase === "rest" && nextExercise
                        ? nextExercise.name_ar
                        : currentExercise.name_ar}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Circular Countdown & Title */}
          <div className="flex flex-col items-center space-y-4 text-center">
            <div className="relative flex h-36 w-36 items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 128 128">
                <circle
                  cx="64"
                  cy="64"
                  r={ringRadius}
                  fill="none"
                  stroke="#1A1F29"
                  strokeWidth="8"
                />
                <circle
                  cx="64"
                  cy="64"
                  r={ringRadius}
                  fill="none"
                  stroke={timer.phase === "work" ? "#C8FF00" : "#FFFFFF"}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-[stroke-dashoffset] duration-500 ease-linear"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-numeric text-3xl font-extrabold tracking-tight text-white">
                  {formatCountdown(timer.secondsLeft)}
                </span>
                <span className="mt-0.5 text-[11px] font-medium text-[#9CA3AF]">
                  {isPaused
                    ? "متوقف مؤقتاً"
                    : timer.phase === "work"
                      ? "وقت التمرين"
                      : "وقت الراحة"}
                </span>
              </div>
            </div>

            {currentExercise && (
              <div className="space-y-2">
                <h1 className="font-heading text-xl font-extrabold text-white">
                  {timer.phase === "rest"
                    ? "استراحة قصيرة — التقط أنفاسك"
                    : currentExercise.name_ar}
                </h1>
                {timer.phase === "work" && currentExercise.instructions && (
                  <p className="mx-auto max-w-md text-sm leading-relaxed text-[#9CA3AF]">
                    {currentExercise.instructions}
                  </p>
                )}
                {timer.phase === "work" &&
                  (currentExercise.warnings ||
                    (currentExercise.alternatives &&
                      currentExercise.alternatives.length > 0)) && (
                    <div className="mx-auto max-w-md space-y-1.5 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-right text-[11px] text-amber-100">
                      {currentExercise.warnings && (
                        <p className="flex items-start gap-1.5">
                          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                          <span>{currentExercise.warnings}</span>
                        </p>
                      )}
                      {currentExercise.alternatives &&
                        currentExercise.alternatives.length > 0 && (
                          <p className="text-[#9CA3AF]">
                            بديل حركي مقترح:{" "}
                            <strong className="text-white">
                              {currentExercise.alternatives[0].name_ar}
                            </strong>{" "}
                            (استشر مختصاً عند وجود ألم)
                          </p>
                        )}
                    </div>
                  )}
              </div>
            )}
          </div>

          {/* Next Exercise Preview */}
          <div className="rounded-2xl border border-white/10 bg-[#1A1F29] px-4 py-3">
            <p className="text-[11px] font-medium text-[#9CA3AF]">
              التمرين القادم
            </p>
            <p className="font-heading mt-0.5 text-sm font-bold text-white">
              {nextExercise
                ? `${nextExercise.name_ar} (${nextExercise.work_seconds} ثانية)`
                : "هذا آخر تمرين في الجلسة — واصل!"}
            </p>
          </div>

          {completionError && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <div className="space-y-2">
                <p>{completionError}</p>
                <button
                  type="button"
                  onClick={() => void finishWorkout()}
                  className="cursor-pointer rounded-lg bg-[#C8FF00] px-3 py-1.5 font-bold text-[#0E1117]"
                >
                  إعادة المحاولة
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Controls */}
        <div className="space-y-3 pb-2">
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={isCompleting}
              onClick={() => setIsPaused((prev) => !prev)}
              className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-4 py-3 text-sm font-bold text-[#0E1117] transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {isPaused ? (
                <>
                  <Play className="h-4 w-4 fill-[#0E1117]" />
                  <span>استئناف</span>
                </>
              ) : (
                <>
                  <Pause className="h-4 w-4 fill-[#0E1117]" />
                  <span>إيقاف مؤقت</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isCompleting}
              onClick={handleSkip}
              className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#1A1F29] px-4 py-3 text-sm font-semibold text-white transition-colors hover:border-[#C8FF00]/50 disabled:opacity-60"
            >
              <SkipForward className="h-4 w-4" />
              <span>تخطي</span>
            </button>
          </div>

          <button
            type="button"
            disabled={isCompleting}
            onClick={() => void finishWorkout()}
            className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#0E1117] px-4 py-2.5 text-xs font-semibold text-[#9CA3AF] transition-colors hover:border-[#C8FF00]/40 hover:text-[#C8FF00] disabled:opacity-60"
          >
            {isCompleting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#C8FF00]" />
                <span>جاري تسجيل التمرين واحتساب النقاط...</span>
              </>
            ) : (
              <span>إنهاء التمرين الآن</span>
            )}
          </button>
        </div>
      </div>

      {/* Exit Confirmation Modal */}
      {showExitConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-5 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-6 text-center">
            <h2 className="font-heading text-lg font-bold text-white">
              هل تريد الخروج من التمرين؟
            </h2>
            <p className="text-xs leading-relaxed text-[#9CA3AF]">
              إذا خرجت الآن قبل الإنهاء فلن يتم احتساب نقاط XP أو تحديث السلسلة
              اليومية لهذه الجلسة.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="min-h-[46px] cursor-pointer rounded-2xl bg-[#C8FF00] px-4 text-sm font-bold text-[#0E1117]"
              >
                متابعة التمرين
              </button>
              <Link
                href="/dashboard"
                className="flex min-h-[46px] items-center justify-center rounded-2xl border border-white/15 bg-[#0E1117] px-4 text-sm font-semibold text-white hover:border-red-400/50"
              >
                خروج
              </Link>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
