"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Crown,
  Flame,
  Loader2,
  Lock,
  Play,
  Sparkles,
  Target,
} from "lucide-react";
import { LEVEL_LABELS, TRACK_SHORT_LABELS } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import { getDurationForLevel } from "@/lib/training/constants";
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
  isTrialActive?: boolean;
}

type GoalFilter = "all" | "fat_loss" | "muscle_gain";

const DAY_TYPE_META: Record<
  string,
  { label: string; badgeClass: string }
> = {
  training: {
    label: "تدريب",
    badgeClass: "bg-[#C8FF00]/15 text-[#C8FF00] border-[#C8FF00]/30",
  },
  recovery: {
    label: "تعافٍ",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  rest: {
    label: "راحة",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  assessment: {
    label: "تقييم",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
};

export function ProgramsBrowserClient({
  userId,
  programs,
  days,
  initialEnrollments,
  activeProgramId,
  initialDuration,
  isPro,
  isTrialActive = false,
}: ProgramsBrowserClientProps) {
  const router = useRouter();
  const [enrollments, setEnrollments] =
    useState<UserProgram[]>(initialEnrollments);
  const [currentActiveId, setCurrentActiveId] = useState<string | null>(
    activeProgramId ?? programs[0]?.id ?? null
  );
  const [goalFilter, setGoalFilter] = useState<GoalFilter>("all");
  const [expandedProgramId, setExpandedProgramId] = useState<string | null>(
    activeProgramId ?? programs[0]?.id ?? null
  );
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredPrograms = useMemo(() => {
    if (goalFilter === "all") return programs;
    return programs.filter((p) => {
      if (goalFilter === "fat_loss") {
        return p.goal === "fat_loss" || p.track === "fat_loss";
      }
      return p.goal === "muscle_gain" || p.track === "muscle";
    });
  }, [programs, goalFilter]);

  const enrollmentMap = new Map(enrollments.map((e) => [e.program_id, e]));

  const handleEnrollOrSwitch = async (program: Program) => {
    if (!program.is_free && !isPro && !isTrialActive) {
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
      setExpandedProgramId(program.id);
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
            user_id: userId,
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
      await supabase
        .from("profiles")
        .update({
          track: program.track,
          level: program.level,
          selected_duration_minutes: program.session_minutes ?? levelDur,
          daily_minutes: program.session_minutes ?? levelDur,
          active_program_id: program.id,
        })
        .eq("id", userId);

      setFeedback(
        `تم تفعيل "${program.title_ar || program.title}" (${program.session_minutes ?? levelDur} دقيقة) كبرنامجك الحالي.`
      );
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
    <main className="mx-auto w-full max-w-lg overflow-x-hidden space-y-5 px-4 py-5 sm:px-6 sm:py-7">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#161B22] px-3 py-2 text-xs font-semibold text-white"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          العودة لليوم
        </Link>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8FF00]">
          <CalendarRange className="h-4 w-4" />
          البرامج التدريبية
        </span>
      </div>

      <section className="rounded-3xl border border-white/10 bg-[#161B22] p-5 space-y-3">
        <div className="space-y-1">
          <h1 className="font-heading text-xl font-bold text-white">
            البرامج التدريبية الـ 6 (30 يوماً)
          </h1>
          <p className="text-xs leading-relaxed text-[#9CA3AF]">
            كل خطة تمتد 30 يوماً مقسّمة إلى مراحل تصاعدية مع أيام راحة وتعافٍ وتقييم، ومدتها مرتبطة بمستوى اللياقة تلقائياً (20 / 40 / 60 دقيقة).
          </p>
        </div>

        <div
          className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-[#0E1117] p-1"
          role="group"
          aria-label="تصفية حسب الهدف"
        >
          {(
            [
              { id: "all", label: "الكل (6)" },
              { id: "fat_loss", label: "خسارة الدهون" },
              { id: "muscle_gain", label: "بناء العضلات" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGoalFilter(tab.id)}
              className={`min-h-[38px] cursor-pointer rounded-xl text-xs font-bold transition-colors ${
                goalFilter === tab.id
                  ? "bg-[#C8FF00] text-[#0E1117]"
                  : "text-[#9CA3AF] hover:text-white"
              }`}
            >
              {tab.label}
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

      {filteredPrograms.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#161B22] p-10 text-center text-xs text-[#9CA3AF]">
          لا توجد برامج منشورة مطابقة حالياً.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPrograms.map((program) => {
            const enroll = enrollmentMap.get(program.id);
            const isActive = currentActiveId === program.id;
            const programDuration =
              program.session_minutes ??
              getDurationForLevel(program.level) ??
              initialDuration;
            const canOpenProgram = isPro || isTrialActive || program.is_free;
            const progDays = days
              .filter((d) => d.program_id === program.id)
              .sort((a, b) => a.day_number - b.day_number);
            const nextDay = progDays.find(
              (d) => enroll && d.day_number === enroll.current_day
            );
            const isExpanded = expandedProgramId === program.id;

            // Group days into ordered phases
            const phases: Array<{ phaseName: string; items: ProgramDay[] }> = [];
            for (const dayRow of progDays) {
              const phaseLabel = dayRow.phase_name?.trim() || "أيام البرنامج";
              const existing = phases.find((p) => p.phaseName === phaseLabel);
              if (existing) {
                existing.items.push(dayRow);
              } else {
                phases.push({ phaseName: phaseLabel, items: [dayRow] });
              }
            }

            return (
              <article
                key={program.id}
                className={`rounded-3xl border p-5 space-y-3.5 transition-colors ${
                  isActive
                    ? "border-[#C8FF00]/60 bg-[#161B22]"
                    : "border-white/10 bg-[#161B22]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#0E1117] px-2.5 py-0.5 text-white">
                      {TRACK_SHORT_LABELS[program.track]} •{" "}
                      {LEVEL_LABELS[program.level]}
                    </span>
                    <span className="font-numeric inline-flex items-center gap-1 rounded-full bg-[#C8FF00]/15 px-2.5 py-0.5 font-bold text-[#C8FF00]">
                      <Clock className="h-3 w-3" />
                      {programDuration} دقيقة
                    </span>
                  </div>
                  <span className="font-numeric text-[#9CA3AF]">
                    {program.duration_days} يوماً
                  </span>
                </div>

                <div>
                  <h2 className="font-heading text-lg font-bold text-white">
                    {program.title_ar || program.title}
                  </h2>
                  {(program.goal_ar || program.description) && (
                    <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
                      {program.goal_ar || program.description}
                    </p>
                  )}
                </div>

                {enroll && (
                  <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs space-y-1.5">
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
                        {nextDay.day_type === "rest" || nextDay.is_rest_day ? (
                          <span className="text-sky-300">
                            <Coffee className="inline h-3 w-3" />{" "}
                            {nextDay.title_ar || "يوم راحة"}
                          </span>
                        ) : (
                          <span className="text-white">
                            {nextDay.title_ar ||
                              nextDay.title_override ||
                              `اليوم ${nextDay.day_number}`}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                )}

                {progDays.length > 0 && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedProgramId(isExpanded ? null : program.id)
                      }
                      className="flex w-full cursor-pointer items-center justify-between rounded-2xl border border-white/10 bg-[#0E1117] px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#C8FF00]/40"
                    >
                      <span className="flex items-center gap-1.5">
                        <Target className="h-3.5 w-3.5 text-[#C8FF00]" />
                        خطة الـ 30 يوماً والمراحل ({phases.length} مراحل)
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-[#9CA3AF]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#9CA3AF]" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0E1117] p-3">
                        {phases.map((phase) => (
                          <div key={phase.phaseName} className="space-y-1.5">
                            <div className="flex items-center justify-between border-b border-white/10 pb-1 text-[11px]">
                              <span className="font-bold text-[#C8FF00]">
                                {phase.phaseName}
                              </span>
                              <span className="font-numeric text-[#9CA3AF]">
                                {phase.items.length === 1
                                  ? `اليوم ${phase.items[0].day_number}`
                                  : `الأيام ${phase.items[0].day_number}–${phase.items[phase.items.length - 1].day_number}`}
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {phase.items.map((d) => {
                                const dayType =
                                  d.day_type ??
                                  (d.is_rest_day ? "rest" : "training");
                                const typeMeta =
                                  DAY_TYPE_META[dayType] ?? DAY_TYPE_META.training;
                                const done = enroll?.completed_days?.includes(
                                  d.day_number
                                );
                                const dayUnlocked =
                                  isPro ||
                                  program.is_free ||
                                  (isTrialActive && d.day_number === 1);
                                const targetId = d.workout_id ?? d.id;

                                return (
                                  <Link
                                    key={d.id}
                                    href={
                                      dayUnlocked
                                        ? `/workout/${targetId}?duration=${programDuration}`
                                        : "/pricing"
                                    }
                                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                                      done
                                        ? "border-[#C8FF00]/40 bg-[#C8FF00]/10"
                                        : dayUnlocked
                                          ? "border-white/10 bg-[#161B22] hover:border-[#C8FF00]/40"
                                          : "border-white/5 bg-[#161B22]/60 opacity-80"
                                    }`}
                                  >
                                    <div className="flex min-w-0 items-center gap-2.5">
                                      <span className="font-numeric flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0E1117] text-[11px] font-bold text-[#C8FF00]">
                                        {done ? (
                                          <Check className="h-3.5 w-3.5" />
                                        ) : (
                                          d.day_number
                                        )}
                                      </span>
                                      <div className="min-w-0">
                                        <p className="truncate font-semibold text-white">
                                          {d.title_ar ||
                                            d.title_override ||
                                            `اليوم ${d.day_number}`}
                                        </p>
                                        <p className="font-numeric text-[10px] text-[#9CA3AF]">
                                          {dayType === "rest"
                                            ? "يوم راحة واستشفاء"
                                            : `${d.estimated_minutes || programDuration} دقيقة`}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      <span
                                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${typeMeta.badgeClass}`}
                                      >
                                        {typeMeta.label}
                                      </span>
                                      {!dayUnlocked && (
                                        <Lock className="h-3.5 w-3.5 text-[#9CA3AF]" />
                                      )}
                                    </div>
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-1">
                  {!canOpenProgram ? (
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
                      {nextDay && (nextDay.workout_id || nextDay.id) ? (
                        <Link
                          href={`/workout/${nextDay.workout_id ?? nextDay.id}?duration=${programDuration}`}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
                        >
                          <Play className="h-4 w-4 fill-current" />
                          {nextDay.day_type === "rest" || nextDay.is_rest_day
                            ? `عرض يوم الراحة (اليوم ${enroll.current_day})`
                            : `استئناف جلسة اليوم ${enroll.current_day} (${programDuration} د)`}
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
                        <Sparkles className="h-4 w-4" />
                      )}
                      {enroll
                        ? "استئناف هذا البرنامج"
                        : `تفعيل البرنامج (${programDuration} دقيقة)`}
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
