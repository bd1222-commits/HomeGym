"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarRange,
  Check,
  CheckCircle2,
  Coffee,
  Crown,
  Loader2,
  Lock,
  Play,
} from "lucide-react";
import { LEVEL_LABELS, TRACK_SHORT_LABELS } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import {
  getDurationForLevel,
  TRAINING_DURATION_OPTIONS,
} from "@/lib/training/constants";
import type {
  Program,
  ProgramDay,
  TrainingDuration,
  UserProgram,
} from "@/types/database";

interface ProgramsBrowserClientProps {
  userId: string;
  programs: Program[];
  days: ProgramDay[];
  initialEnrollments: UserProgram[];
  activeProgramId: string | null;
  initialDuration: TrainingDuration;
  isPro: boolean;
}

export function ProgramsBrowserClient({
  userId,
  programs,
  days,
  initialEnrollments,
  activeProgramId,
  initialDuration,
  isPro,
}: ProgramsBrowserClientProps) {
  const router = useRouter();
  const [enrollments, setEnrollments] =
    useState<UserProgram[]>(initialEnrollments);
  const [currentActiveId, setCurrentActiveId] = useState<string | null>(
    activeProgramId
  );
  const [selectedDuration, setSelectedDuration] =
    useState<TrainingDuration>(initialDuration);
  const [savingDuration, setSavingDuration] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSelectDuration = async (dur: TrainingDuration) => {
    if (dur === selectedDuration || savingDuration) return;
    setSelectedDuration(dur);
    setSavingDuration(true);
    try {
      const supabase = createClient();
      await supabase
        .from("profiles")
        .update({ selected_duration_minutes: dur })
        .eq("id", userId);
    } catch {
      // Non-blocking
    } finally {
      setSavingDuration(false);
    }
  };

  const enrollmentMap = new Map(enrollments.map((e) => [e.program_id, e]));

  const handleEnrollOrSwitch = async (program: Program) => {
    if (!program.is_free && !isPro) {
      router.push("/pricing");
      return;
    }

    setLoadingId(program.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("enroll_in_program", {
        p_program_id: program.id,
      });

      if (error) throw error;

      const res = data as {
        enrollment_id: string;
        program_id: string;
        current_day: number;
        status: UserProgram["status"];
      };

      setCurrentActiveId(program.id);
      setEnrollments((prev) => {
        const exists = prev.some((e) => e.program_id === program.id);
        if (exists) {
          return prev.map((e) =>
            e.program_id === program.id ? { ...e, status: res.status } : e
          );
        }
        return [
          {
            id: res.enrollment_id,
            user_id: "",
            program_id: program.id,
            current_day: res.current_day,
            completed_days: [],
            status: res.status,
            started_at: new Date().toISOString(),
            last_activity_at: new Date().toISOString(),
            completed_at: null,
          },
          ...prev,
        ];
      });

      const levelDur = getDurationForLevel(program.level);
      setSelectedDuration(levelDur);
      await supabase
        .from("profiles")
        .update({ selected_duration_minutes: levelDur })
        .eq("id", userId);

      setFeedback(`تم تفعيل برنامج "${program.title}" (${levelDur} دقيقة) كبرنامجك الحالي.`);
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر الاشتراك في البرنامج."
      );
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <main className="mx-auto w-full max-w-lg space-y-5 px-5 py-5 sm:px-6 sm:py-7">
      <div className="flex items-center justify-between">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-2 text-xs font-semibold text-white"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          العودة لليوم
        </Link>
        <span className="inline-flex items-center gap-1.5 text-xs text-[#C8FF00]">
          <CalendarRange className="h-4 w-4" />
          البرامج التدريبية
        </span>
      </div>

      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 space-y-3">
        <h1 className="font-heading text-xl font-bold text-white">
          البرامج التدريبية المنظمة (6 خطط أساسية)
        </h1>
        <p className="text-xs leading-relaxed text-[#9CA3AF]">
          كل برنامج يحفظ تقدمه بشكل مستقل دون التأثير على البرامج الأخرى. يمكنك التبديل أو استئناف أي برنامج في أي وقت مع دعم 3 مدد تدريبية.
        </p>
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          {TRAINING_DURATION_OPTIONS.map((opt) => (
            <button
              key={opt.minutes}
              type="button"
              disabled={savingDuration}
              onClick={() => void handleSelectDuration(opt.minutes)}
              className={`font-numeric cursor-pointer rounded-xl border py-2 text-xs font-bold transition-colors disabled:opacity-60 ${
                selectedDuration === opt.minutes
                  ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                  : "border-white/10 bg-[#0E1117] text-[#9CA3AF] hover:text-white"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {programs.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-10 text-center text-xs text-[#9CA3AF]">
          لا توجد برامج منشورة حالياً.
        </div>
      ) : (
        <div className="space-y-4">
          {programs.map((program) => {
            const enroll = enrollmentMap.get(program.id);
            const isActive = currentActiveId === program.id;
            const locked = !program.is_free && !isPro;
            const progDays = days
              .filter((d) => d.program_id === program.id)
              .sort((a, b) => a.day_number - b.day_number);
            const nextDay = progDays.find(
              (d) =>
                enroll &&
                d.day_number === enroll.current_day
            );

            return (
              <article
                key={program.id}
                className={`rounded-3xl border p-5 space-y-3 ${
                  isActive
                    ? "border-[#C8FF00]/60 bg-[#1A1F29]"
                    : "border-white/10 bg-[#1A1F29]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-[#0E1117] px-2.5 py-0.5 text-white">
                      {TRACK_SHORT_LABELS[program.track]} •{" "}
                      {LEVEL_LABELS[program.level]}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        program.is_free
                          ? "bg-[#C8FF00]/15 text-[#C8FF00]"
                          : "bg-amber-500/15 text-amber-300"
                      }`}
                    >
                      {program.is_free ? "مجاني" : "PRO"}
                    </span>
                  </div>
                  <span className="font-numeric text-[#9CA3AF]">
                    {program.duration_days} يوماً
                  </span>
                </div>

                <div>
                  <h2 className="font-heading text-lg font-bold text-white">
                    {program.title}
                  </h2>
                  {program.weekly_split && (
                    <p className="mt-0.5 text-[11px] font-semibold text-[#C8FF00]">
                      التوزيع: {program.weekly_split}
                    </p>
                  )}
                  {(program.goal_ar || program.description) && (
                    <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
                      {program.goal_ar || program.description}
                    </p>
                  )}
                </div>

                {enroll && (
                  <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[#9CA3AF]">تقدمك في البرنامج</span>
                      <span className="font-numeric font-bold text-[#C8FF00]">
                        اليوم {enroll.current_day} / {program.duration_days}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#C8FF00]"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              ((enroll.completed_days?.length ?? 0) /
                                Math.max(1, program.duration_days)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                    {nextDay && (
                      <p className="text-[11px] text-[#9CA3AF]">
                        المحطة التالية:{" "}
                        {nextDay.is_rest_day ? (
                          <span className="text-sky-300">
                            <Coffee className="inline h-3 w-3" /> يوم راحة
                          </span>
                        ) : (
                          <span className="text-white">
                            {nextDay.title_override || "جلسة تدريب"}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                )}

                {progDays.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {progDays.slice(0, 6).map((d) => {
                      const done = enroll?.completed_days?.includes(
                        d.day_number
                      );
                      return (
                        <span
                          key={d.id}
                          className={`font-numeric inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] ${
                            done
                              ? "border-[#C8FF00]/40 bg-[#C8FF00]/10 text-[#C8FF00]"
                              : d.is_rest_day
                                ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
                                : "border-white/10 bg-[#0E1117] text-[#9CA3AF]"
                          }`}
                        >
                          {done && <Check className="h-2.5 w-2.5" />}
                          {d.is_rest_day ? "راحة" : `ي${d.day_number}`}
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="pt-1">
                  {locked ? (
                    <Link
                      href="/pricing"
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 text-xs font-bold text-[#C8FF00]"
                    >
                      <Lock className="h-4 w-4" />
                      افتح البرنامج مع HomeGym PRO
                      <Crown className="h-4 w-4" />
                    </Link>
                  ) : isActive && enroll ? (
                    <div className="flex gap-2">
                      {nextDay && !nextDay.is_rest_day && nextDay.workout_id ? (
                        <Link
                          href={`/workout/${nextDay.workout_id}?duration=${selectedDuration}`}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
                        >
                          <Play className="h-4 w-4 fill-current" />
                          استئناف جلسة اليوم {enroll.current_day} ({selectedDuration} د)
                        </Link>
                      ) : (
                        <Link
                          href="/dashboard"
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          البرنامج النشط حالياً
                        </Link>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={loadingId === program.id}
                      onClick={() => void handleEnrollOrSwitch(program)}
                      className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
                    >
                      {loadingId === program.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                      {enroll ? "استئناف هذا البرنامج" : "بدء البرنامج الآن"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
