"use client";

import { useMemo, useState } from "react";
import {
  CalendarRange,
  CheckCircle2,
  Clock,
  Coffee,
  Edit3,
  Eye,
  Flame,
  Loader2,
  Save,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { ProgramDayExercisesModal } from "@/components/admin/ProgramDayExercisesModal";
import { LEVEL_LABELS, TRACK_SHORT_LABELS } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import { getDurationForLevel } from "@/lib/training/constants";
import type {
  CooldownRoutine,
  Exercise,
  Program,
  ProgramDay,
  ProgramDayExercise,
  TrainingDuration,
  WarmupRoutine,
  Workout,
  WorkoutExerciseConfig,
} from "@/types/database";

interface TrainingPlansTabProps {
  initialPrograms: Program[];
  initialProgramDays: ProgramDay[];
  initialProgramDayExercises?: ProgramDayExercise[];
  initialWorkouts: Workout[];
  initialWorkoutExercises: WorkoutExerciseConfig[];
  exercises: Exercise[];
  warmups: WarmupRoutine[];
  cooldowns: CooldownRoutine[];
}

const DAY_TYPE_LABELS: Record<string, { label: string; cls: string }> = {
  training: {
    label: "تدريب",
    cls: "bg-[#C8FF00]/15 text-[#C8FF00] border-[#C8FF00]/30",
  },
  recovery: {
    label: "تعافٍ",
    cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  rest: {
    label: "راحة",
    cls: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  assessment: {
    label: "تقييم",
    cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
};

export function TrainingPlansTab({
  initialPrograms,
  initialProgramDays,
  initialProgramDayExercises = [],
  exercises,
  warmups,
  cooldowns,
}: TrainingPlansTabProps) {
  const [programs, setPrograms] = useState<Program[]>(initialPrograms);
  const [days, setDays] = useState<ProgramDay[]>(initialProgramDays);
  const [dayExercises, setDayExercises] = useState<ProgramDayExercise[]>(
    initialProgramDayExercises
  );

  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    initialPrograms[0]?.id ?? ""
  );
  const [editingDayExercisesFor, setEditingDayExercisesFor] =
    useState<ProgramDay | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Plan Edit Modal
  const [planEditOpen, setPlanEditOpen] = useState(false);
  const [pTitle, setPTitle] = useState("");
  const [pGoal, setPGoal] = useState("");
  const [pSessionMinutes, setPSessionMinutes] = useState<TrainingDuration>(20);
  const [pIsFree, setPIsFree] = useState(false);
  const [pIsPublished, setPIsPublished] = useState(true);
  const [pWarmupId, setPWarmupId] = useState("");
  const [pCooldownId, setPCooldownId] = useState("");

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedPlan =
    programs.find((p) => p.id === selectedPlanId) ?? programs[0] ?? null;

  const planDays = useMemo(
    () =>
      days
        .filter((d) => d.program_id === selectedPlan?.id)
        .sort((a, b) => a.day_number - b.day_number),
    [days, selectedPlan]
  );

  const phases = useMemo(() => {
    const grouped: Array<{ phaseName: string; items: ProgramDay[] }> = [];
    for (const d of planDays) {
      const label = d.phase_name?.trim() || "أيام البرنامج";
      const bucket = grouped.find((g) => g.phaseName === label);
      if (bucket) bucket.items.push(d);
      else grouped.push({ phaseName: label, items: [d] });
    }
    return grouped;
  }, [planDays]);

  const exercisesCountByDay = useMemo(() => {
    const map = new Map<
      string,
      { warmup: number; main: number; cooldown: number }
    >();
    for (const row of dayExercises) {
      const cur = map.get(row.program_day_id) ?? {
        warmup: 0,
        main: 0,
        cooldown: 0,
      };
      if (row.section === "warmup") cur.warmup += 1;
      else if (row.section === "cooldown") cur.cooldown += 1;
      else cur.main += 1;
      map.set(row.program_day_id, cur);
    }
    return map;
  }, [dayExercises]);

  const openEditPlan = (plan: Program) => {
    setPTitle(plan.title_ar || plan.title);
    setPGoal(plan.goal_ar ?? plan.description ?? "");
    setPSessionMinutes(
      plan.session_minutes ?? getDurationForLevel(plan.level)
    );
    setPIsFree(plan.is_free);
    setPIsPublished(plan.is_published);
    setPWarmupId(plan.default_warmup_id ?? "");
    setPCooldownId(plan.default_cooldown_id ?? "");
    setErrorMsg(null);
    setPlanEditOpen(true);
  };

  const handleSavePlan = async (bumpVersion = false) => {
    if (!selectedPlan) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const nextVersion = bumpVersion
        ? (selectedPlan.version ?? 1) + 1
        : (selectedPlan.version ?? 1);
      const nextTitle = pTitle.trim() || selectedPlan.title;
      const { data, error } = await supabase
        .from("programs")
        .update({
          title: nextTitle,
          title_ar: nextTitle,
          goal_ar: pGoal.trim() || null,
          description: pGoal.trim() || null,
          session_minutes: pSessionMinutes,
          is_free: pIsFree,
          is_published: pIsPublished,
          default_warmup_id: pWarmupId || null,
          default_cooldown_id: pCooldownId || null,
          version: nextVersion,
          updated_at: new Date().toISOString(),
        })
        .eq("id", selectedPlan.id)
        .select("*")
        .single();
      if (error) throw error;

      const updated = data as Program;
      setPrograms((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      await supabase.rpc("admin_write_audit_log", {
        p_action: bumpVersion
          ? "publish_plan_version"
          : "update_training_plan",
        p_entity_type: "program",
        p_entity_id: updated.id,
        p_old_values: { version: selectedPlan.version },
        p_new_values: {
          version: nextVersion,
          session_minutes: pSessionMinutes,
          is_published: pIsPublished,
        },
      });
      setPlanEditOpen(false);
      setFeedback(
        bumpVersion
          ? `تم نشر الإصدار الجديد v${nextVersion} للخطة بنجاح.`
          : "تم حفظ إعدادات الخطة التدريبية في Supabase."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر تحديث الخطة.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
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

      {/* 6 Core Plans Cards */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {programs.map((plan) => {
          const active = plan.id === selectedPlan?.id;
          const mins = plan.session_minutes ?? getDurationForLevel(plan.level);
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => setSelectedPlanId(plan.id)}
              className={`rounded-3xl border p-4 text-right transition ${
                active
                  ? "border-[#C8FF00] bg-[#1A1F29]"
                  : "border-white/10 bg-[#1A1F29] hover:border-white/25"
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="rounded-full bg-[#0E1117] px-2.5 py-0.5 font-bold text-[#C8FF00]">
                  {TRACK_SHORT_LABELS[plan.track]} • {LEVEL_LABELS[plan.level]}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-bold ${
                    plan.is_published
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-white/10 text-[#9CA3AF]"
                  }`}
                >
                  {plan.is_published ? "منشور" : "مسودة"}
                </span>
              </div>
              <h3 className="font-heading mt-2 text-sm font-bold text-white">
                {plan.title_ar || plan.title}
              </h3>
              <div className="font-numeric mt-2 flex items-center gap-2 text-[11px] text-[#9CA3AF]">
                <span className="inline-flex items-center gap-1 text-[#C8FF00]">
                  <Clock className="h-3 w-3" />
                  {mins} دقيقة
                </span>
                <span>•</span>
                <span>{plan.duration_days} يوماً</span>
              </div>
            </button>
          );
        })}
      </section>

      {selectedPlan && (
        <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h2 className="font-heading text-lg font-bold text-white">
                {selectedPlan.title_ar || selectedPlan.title}
              </h2>
              <p className="mt-1 text-xs text-[#9CA3AF]">
                {selectedPlan.goal_ar ||
                  selectedPlan.description ||
                  "إدارة الأيام الـ 30 والمراحل والتمارين لكل قسم."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openEditPlan(selectedPlan)}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#0E1117] px-3.5 text-xs font-semibold text-white hover:border-[#C8FF00]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                تعديل إعدادات الخطة
              </button>
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-3.5 text-xs font-bold text-[#0E1117]"
              >
                <Eye className="h-3.5 w-3.5" />
                معاينة البرنامج
              </button>
            </div>
          </div>

          {phases.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-[#0E1117] p-8 text-center text-xs text-[#9CA3AF]">
              لا توجد أيام مسجلة في هذا البرنامج بعد.
            </div>
          ) : (
            <div className="space-y-4">
              {phases.map((phase) => (
                <div
                  key={phase.phaseName}
                  className="space-y-2.5 rounded-2xl border border-white/10 bg-[#0E1117] p-4"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-2 text-xs">
                    <span className="font-bold text-[#C8FF00]">
                      {phase.phaseName}
                    </span>
                    <span className="font-numeric text-[#9CA3AF]">
                      {phase.items.length} أيام
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {phase.items.map((day) => {
                      const dType =
                        day.day_type ?? (day.is_rest_day ? "rest" : "training");
                      const meta =
                        DAY_TYPE_LABELS[dType] ?? DAY_TYPE_LABELS.training;
                      const secCounts = exercisesCountByDay.get(day.id) ?? {
                        warmup: 0,
                        main: 0,
                        cooldown: 0,
                      };

                      return (
                        <div
                          key={day.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#161B22] p-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-numeric rounded-md bg-[#0E1117] px-2 py-0.5 text-[11px] font-bold text-[#C8FF00]">
                                ي{day.day_number}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.cls}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <p className="truncate text-xs font-bold text-white">
                              {day.title_ar ||
                                day.title_override ||
                                `اليوم ${day.day_number}`}
                            </p>
                            <p className="font-numeric text-[10px] text-[#9CA3AF]">
                              {dType === "rest" ? (
                                <span className="inline-flex items-center gap-1 text-sky-300">
                                  <Coffee className="h-3 w-3" /> راحة واستشفاء
                                </span>
                              ) : (
                                <>
                                  {day.estimated_minutes ||
                                    selectedPlan.session_minutes}{" "}
                                  د • إحماء ({secCounts.warmup}) • أساسي (
                                  {secCounts.main}) • تهدئة (
                                  {secCounts.cooldown})
                                </>
                              )}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => setEditingDayExercisesFor(day)}
                            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-3 py-2 text-[11px] font-bold text-[#C8FF00] hover:bg-[#C8FF00]/20"
                          >
                            <Wrench className="h-3.5 w-3.5" />
                            <span>إدارة اليوم</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Day & Section Exercises Modal */}
      {editingDayExercisesFor && selectedPlan && (
        <ProgramDayExercisesModal
          programTitle={selectedPlan.title_ar || selectedPlan.title}
          day={editingDayExercisesFor}
          exercises={exercises}
          dayExercises={dayExercises.filter(
            (row) => row.program_day_id === editingDayExercisesFor.id
          )}
          onClose={() => setEditingDayExercisesFor(null)}
          onDayUpdated={(updatedDay) => {
            setDays((prev) =>
              prev.map((d) => (d.id === updatedDay.id ? updatedDay : d))
            );
            setEditingDayExercisesFor(updatedDay);
          }}
          onDayExercisesChanged={(programDayId, nextItems) => {
            setDayExercises((prev) => [
              ...prev.filter((row) => row.program_day_id !== programDayId),
              ...nextItems,
            ]);
          }}
        />
      )}

      {/* Edit Plan Settings Modal */}
      {planEditOpen && selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-lg space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-5 text-xs">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-heading text-base font-bold text-white">
                تعديل إعدادات الخطة التدريبية
              </h3>
              <button
                type="button"
                onClick={() => setPlanEditOpen(false)}
                className="cursor-pointer rounded-xl p-1 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-[#9CA3AF]">اسم الخطة</label>
              <input
                type="text"
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#9CA3AF]">وصف / هدف الخطة</label>
              <textarea
                rows={2}
                value={pGoal}
                onChange={(e) => setPGoal(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-white"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  مدة الحصة (دقائق)
                </label>
                <select
                  value={pSessionMinutes}
                  onChange={(e) =>
                    setPSessionMinutes(Number(e.target.value) as TrainingDuration)
                  }
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  <option value={20}>20 دقيقة (مبتدئ)</option>
                  <option value={40}>40 دقيقة (متوسط)</option>
                  <option value={60}>60 دقيقة (متقدم)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  إحماء افتراضي
                </label>
                <select
                  value={pWarmupId}
                  onChange={(e) => setPWarmupId(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  <option value="">حسب كل يوم</option>
                  {warmups.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  تهدئة افتراضية
                </label>
                <select
                  value={pCooldownId}
                  onChange={(e) => setPCooldownId(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  <option value="">حسب كل يوم</option>
                  {cooldowns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-white">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={pIsPublished}
                  onChange={(e) => setPIsPublished(e.target.checked)}
                  className="accent-[#C8FF00]"
                />
                منشور للمستخدمين
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={pIsFree}
                  onChange={(e) => setPIsFree(e.target.checked)}
                  className="accent-[#C8FF00]"
                />
                متاح مجاناً (اليوم الأول مفتوح بالتجربة دائماً)
              </label>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePlan(false)}
                className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#C8FF00] font-bold text-[#0E1117]"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                حفظ التغييرات
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePlan(true)}
                className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 font-bold text-[#C8FF00]"
              >
                <Sparkles className="h-4 w-4" />
                حفظ ونشر إصدار جديد
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Program Preview Modal */}
      {previewOpen && selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-2xl space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-5 text-xs">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="font-heading text-base font-bold text-white">
                  معاينة البرنامج: {selectedPlan.title_ar || selectedPlan.title}
                </h3>
                <p className="font-numeric text-[11px] text-[#C8FF00]">
                  {selectedPlan.duration_days} يوماً •{" "}
                  {selectedPlan.session_minutes ??
                    getDurationForLevel(selectedPlan.level)}{" "}
                  دقيقة للجلسة
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="cursor-pointer rounded-xl p-1 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
              {phases.map((phase) => (
                <div
                  key={phase.phaseName}
                  className="space-y-1.5 rounded-2xl border border-white/10 bg-[#0E1117] p-3"
                >
                  <p className="font-bold text-[#C8FF00]">{phase.phaseName}</p>
                  {phase.items.map((d) => {
                    const sec = exercisesCountByDay.get(d.id) ?? {
                      warmup: 0,
                      main: 0,
                      cooldown: 0,
                    };
                    return (
                      <div
                        key={d.id}
                        className="flex items-center justify-between rounded-xl bg-[#161B22] px-3 py-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-numeric font-bold text-[#C8FF00]">
                            ي{d.day_number}
                          </span>
                          <span className="text-white">
                            {d.title_ar || `اليوم ${d.day_number}`}
                          </span>
                        </div>
                        <span className="font-numeric text-[11px] text-[#9CA3AF]">
                          {d.day_type === "rest"
                            ? "راحة"
                            : `${sec.warmup} إحماء • ${sec.main} أساسي • ${sec.cooldown} تهدئة`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl bg-[#C8FF00] px-4 font-bold text-[#0E1117]"
              >
                <CheckCircle2 className="h-4 w-4" />
                إغلاق المعاينة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
