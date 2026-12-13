"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarRange,
  CheckCircle2,
  Clock,
  Coffee,
  Eye,
  GripVertical,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { LEVEL_LABELS, TRACK_SHORT_LABELS } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import type {
  CooldownRoutine,
  Exercise,
  Program,
  ProgramDay,
  WarmupRoutine,
  Workout,
  WorkoutExerciseConfig,
} from "@/types/database";

interface TrainingPlansTabProps {
  initialPrograms: Program[];
  initialProgramDays: ProgramDay[];
  initialWorkouts: Workout[];
  initialWorkoutExercises: WorkoutExerciseConfig[];
  exercises: Exercise[];
  warmups: WarmupRoutine[];
  cooldowns: CooldownRoutine[];
}

export function TrainingPlansTab({
  initialPrograms,
  initialProgramDays,
  initialWorkouts,
  initialWorkoutExercises,
  exercises,
  warmups,
  cooldowns,
}: TrainingPlansTabProps) {
  const [programs, setPrograms] = useState<Program[]>(initialPrograms);
  const [days, setDays] = useState<ProgramDay[]>(initialProgramDays);
  const [workouts, setWorkouts] = useState<Workout[]>(initialWorkouts);
  const [workoutExercises, setWorkoutExercises] = useState<
    WorkoutExerciseConfig[]
  >(initialWorkoutExercises);

  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    initialPrograms[0]?.id ?? ""
  );
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string | null>(
    null
  );
  const [durationTab, setDurationTab] = useState<15 | 30 | 45>(15);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Plan edit modal
  const [planEditOpen, setPlanEditOpen] = useState(false);
  const [pTitle, setPTitle] = useState("");
  const [pGoal, setPGoal] = useState("");
  const [pSplit, setPSplit] = useState("");
  const [pIsFree, setPIsFree] = useState(false);
  const [pIsPublished, setPIsPublished] = useState(true);
  const [pWarmupId, setPWarmupId] = useState("");
  const [pCooldownId, setPCooldownId] = useState("");

  // Add exercise to workout
  const [addExerciseId, setAddExerciseId] = useState(
    exercises.find((e) => e.category !== "warmup" && e.category !== "cooldown")
      ?.id ?? ""
  );

  // Add day state
  const [newDayNum, setNewDayNum] = useState(31);
  const [newDayIsRest, setNewDayIsRest] = useState(false);
  const [newDayWorkoutId, setNewDayWorkoutId] = useState(
    initialWorkouts[0]?.id ?? ""
  );

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const exerciseMap = useMemo(
    () => new Map(exercises.map((e) => [e.id, e])),
    [exercises]
  );
  const workoutMap = useMemo(
    () => new Map(workouts.map((w) => [w.id, w])),
    [workouts]
  );

  const selectedPlan =
    programs.find((p) => p.id === selectedPlanId) ?? programs[0] ?? null;

  const planDays = useMemo(
    () =>
      days
        .filter((d) => d.program_id === selectedPlan?.id)
        .sort((a, b) => a.day_number - b.day_number),
    [days, selectedPlan]
  );

  const activeWorkout =
    (selectedWorkoutId ? workoutMap.get(selectedWorkoutId) : null) ??
    (() => {
      const firstTrainingDay = planDays.find(
        (d) => !d.is_rest_day && d.workout_id
      );
      return firstTrainingDay?.workout_id
        ? workoutMap.get(firstTrainingDay.workout_id) ?? null
        : null;
    })();

  const activeWorkoutConfigs = useMemo(() => {
    if (!activeWorkout) return [];
    return workoutExercises
      .filter((we) => we.workout_id === activeWorkout.id)
      .sort((a, b) => a.order_index - b.order_index);
  }, [activeWorkout, workoutExercises]);

  const openEditPlan = (plan: Program) => {
    setPTitle(plan.title);
    setPGoal(plan.goal_ar ?? "");
    setPSplit(plan.weekly_split ?? "");
    setPIsFree(plan.is_free);
    setPIsPublished(plan.is_published);
    setPWarmupId(plan.default_warmup_id ?? "");
    setPCooldownId(plan.default_cooldown_id ?? "");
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
      const { data, error } = await supabase
        .from("programs")
        .update({
          title: pTitle.trim() || selectedPlan.title,
          goal_ar: pGoal.trim() || null,
          weekly_split: pSplit.trim() || null,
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
        p_action: bumpVersion ? "publish_plan_version" : "update_training_plan",
        p_entity_type: "program",
        p_entity_id: updated.id,
        p_old_values: { version: selectedPlan.version },
        p_new_values: { version: nextVersion, is_published: pIsPublished },
      });
      setPlanEditOpen(false);
      setFeedback(
        bumpVersion
          ? `تم نشر الإصدار الجديد v${nextVersion} للخطة دون المساس بلقطات المتدربين الحاليين.`
          : "تم حفظ إعدادات الخطة التدريبية."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر تحديث الخطة.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDayRest = async (day: ProgramDay) => {
    const supabase = createClient();
    const nextRest = !day.is_rest_day;
    const { data, error } = await supabase
      .from("program_days")
      .update({
        is_rest_day: nextRest,
        workout_id: nextRest ? null : day.workout_id || workouts[0]?.id || null,
      })
      .eq("id", day.id)
      .select("*")
      .single();
    if (!error && data) {
      setDays((prev) =>
        prev.map((d) => (d.id === day.id ? (data as ProgramDay) : d))
      );
    }
  };

  const handleAssignDayWorkout = async (day: ProgramDay, workoutId: string) => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("program_days")
      .update({
        is_rest_day: false,
        workout_id: workoutId,
      })
      .eq("id", day.id)
      .select("*")
      .single();
    if (!error && data) {
      setDays((prev) =>
        prev.map((d) => (d.id === day.id ? (data as ProgramDay) : d))
      );
      setSelectedWorkoutId(workoutId);
    }
  };

  const handleAddDay = async () => {
    if (!selectedPlan) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("program_days")
        .upsert(
          {
            program_id: selectedPlan.id,
            day_number: Math.max(1, Number(newDayNum) || 1),
            is_rest_day: newDayIsRest,
            workout_id: newDayIsRest ? null : newDayWorkoutId || null,
          },
          { onConflict: "program_id,day_number" }
        )
        .select("*")
        .single();
      if (error) throw error;
      const saved = data as ProgramDay;
      setDays((prev) => {
        const exists = prev.some((d) => d.id === saved.id);
        return exists
          ? prev.map((d) => (d.id === saved.id ? saved : d))
          : [...prev, saved];
      });
      setFeedback(`تم حفظ اليوم ${saved.day_number}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر إضافة اليوم.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDay = async (day: ProgramDay) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("program_days")
      .delete()
      .eq("id", day.id);
    if (!error) {
      setDays((prev) => prev.filter((d) => d.id !== day.id));
      setFeedback(
        `تم حذف اليوم ${day.day_number} من جدول الخطة مع الحفاظ على سجلات المتدربين السابقة.`
      );
    }
  };

  const handleSaveWorkoutRoutines = async (patch: Partial<Workout>) => {
    if (!activeWorkout) return;
    const supabase = createClient();
    const { data, error } = await supabase
      .from("workouts")
      .update(patch)
      .eq("id", activeWorkout.id)
      .select("*")
      .single();
    if (!error && data) {
      setWorkouts((prev) =>
        prev.map((w) => (w.id === activeWorkout.id ? (data as Workout) : w))
      );
      setFeedback("تم تحديث إعدادات الإحماء والتهدئة للجلسة.");
    }
  };

  const persistWorkoutOrder = async (ordered: WorkoutExerciseConfig[]) => {
    const supabase = createClient();
    const reindexed = ordered.map((item, idx) => ({
      ...item,
      order_index: idx + 1,
    }));
    setWorkoutExercises((prev) => [
      ...prev.filter((we) => we.workout_id !== activeWorkout?.id),
      ...reindexed,
    ]);

    // Update sequentially using temporary high offsets to satisfy unique(workout_id, order_index)
    for (let i = 0; i < reindexed.length; i++) {
      await supabase
        .from("workout_exercises")
        .update({ order_index: 1000 + i })
        .eq("id", reindexed[i].id);
    }
    for (let i = 0; i < reindexed.length; i++) {
      await supabase
        .from("workout_exercises")
        .update({ order_index: i + 1 })
        .eq("id", reindexed[i].id);
    }
    setFeedback("تم حفظ ترتيب التمارين في قاعدة البيانات.");
  };

  const handleMoveConfig = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= activeWorkoutConfigs.length) return;
    const copy = [...activeWorkoutConfigs];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    void persistWorkoutOrder(copy);
  };

  const handleDropConfig = (targetIdx: number) => {
    if (dragIndex === null || dragIndex === targetIdx) {
      setDragIndex(null);
      return;
    }
    const copy = [...activeWorkoutConfigs];
    const [moved] = copy.splice(dragIndex, 1);
    copy.splice(targetIdx, 0, moved);
    setDragIndex(null);
    void persistWorkoutOrder(copy);
  };

  const handleAddExerciseToWorkout = async () => {
    if (!activeWorkout || !addExerciseId) return;
    const ex = exerciseMap.get(addExerciseId);
    const nextOrder =
      activeWorkoutConfigs.reduce(
        (max, c) => Math.max(max, c.order_index),
        0
      ) + 1;
    const supabase = createClient();
    const { data, error } = await supabase
      .from("workout_exercises")
      .insert({
        workout_id: activeWorkout.id,
        exercise_id: addExerciseId,
        order_index: nextOrder,
        sets_15: 2,
        reps_15: ex?.default_reps ?? 10,
        duration_seconds_15: ex?.default_duration_seconds ?? null,
        rest_between_sets_15: 45,
        rest_after_exercise_15: 30,
        sets_30: 3,
        reps_30: ex?.default_reps ?? 12,
        duration_seconds_30: ex?.default_duration_seconds ?? null,
        rest_between_sets_30: 45,
        rest_after_exercise_30: 30,
        sets_45: 4,
        reps_45: ex?.default_reps ?? 15,
        duration_seconds_45: ex?.default_duration_seconds ?? null,
        rest_between_sets_45: 45,
        rest_after_exercise_45: 30,
      })
      .select("*")
      .single();
    if (!error && data) {
      setWorkoutExercises((prev) => [...prev, data as WorkoutExerciseConfig]);
      setFeedback("تمت إضافة التمرين للجلسة دون تكرار السجل المركزي.");
    }
  };

  const handleUpdateConfigField = async (
    cfg: WorkoutExerciseConfig,
    patch: Partial<WorkoutExerciseConfig>
  ) => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("workout_exercises")
      .update(patch)
      .eq("id", cfg.id)
      .select("*")
      .single();
    if (!error && data) {
      setWorkoutExercises((prev) =>
        prev.map((item) =>
          item.id === cfg.id ? (data as WorkoutExerciseConfig) : item
        )
      );
    }
  };

  const handleRemoveConfig = async (cfgId: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("workout_exercises")
      .delete()
      .eq("id", cfgId);
    if (!error) {
      setWorkoutExercises((prev) => prev.filter((item) => item.id !== cfgId));
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* 6 Core Plans Selector */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {programs.map((plan) => {
          const active = selectedPlan?.id === plan.id;
          return (
            <div
              key={plan.id}
              className={`rounded-3xl border p-4 transition ${
                active
                  ? "border-[#C8FF00] bg-[#1A1F29]"
                  : "border-white/10 bg-[#1A1F29] hover:border-white/25"
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setSelectedPlanId(plan.id);
                  setSelectedWorkoutId(null);
                }}
                className="w-full cursor-pointer text-right"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="rounded-full bg-[#0E1117] px-2.5 py-0.5 text-[#C8FF00]">
                    {TRACK_SHORT_LABELS[plan.track]} • {LEVEL_LABELS[plan.level]}
                  </span>
                  <span className="font-numeric text-[#9CA3AF]">
                    v{plan.version ?? 1} • {plan.is_published ? "نشط" : "متوقف"}
                  </span>
                </div>
                <h3 className="font-heading mt-2 text-base font-bold text-white">
                  {plan.title}
                </h3>
                <p className="mt-1 text-[11px] text-[#9CA3AF]">
                  {plan.weekly_split || `${plan.duration_days} يوماً`}
                </p>
              </button>
              {active && (
                <div className="mt-3 flex gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => openEditPlan(plan)}
                    className="cursor-pointer rounded-lg border border-white/15 bg-[#0E1117] px-3 py-1.5 text-[11px] font-semibold text-white hover:border-[#C8FF00]"
                  >
                    تعديل بيانات الخطة / نشر إصدار
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </section>

      {selectedPlan && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* 30-Day Schedule Column */}
          <section className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <CalendarRange className="h-4 w-4 text-[#C8FF00]" />
                <h3 className="font-heading text-sm font-bold text-white">
                  جدول الـ 30 يوماً ({planDays.length})
                </h3>
              </div>
            </div>

            <div className="max-h-[520px] space-y-2 overflow-y-auto pl-1">
              {planDays.map((day) => {
                const linked = day.workout_id
                  ? workoutMap.get(day.workout_id)
                  : null;
                const isSelectedWorkout =
                  !day.is_rest_day &&
                  day.workout_id &&
                  activeWorkout?.id === day.workout_id;
                return (
                  <div
                    key={day.id}
                    className={`rounded-2xl border p-3 text-xs ${
                      isSelectedWorkout
                        ? "border-[#C8FF00]/60 bg-[#0E1117]"
                        : "border-white/10 bg-[#0E1117]/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-numeric font-bold text-[#C8FF00]">
                        اليوم {day.day_number}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleDayRest(day)}
                          className={`cursor-pointer rounded-lg px-2 py-1 text-[10px] font-bold ${
                            day.is_rest_day
                              ? "bg-sky-500/20 text-sky-300"
                              : "bg-white/10 text-[#9CA3AF]"
                          }`}
                        >
                          {day.is_rest_day ? "يوم راحة" : "تبديل لراحة"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDay(day)}
                          title="حذف اليوم"
                          className="cursor-pointer rounded-lg p-1 text-red-300 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {day.is_rest_day ? (
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-sky-300">
                        <Coffee className="h-3.5 w-3.5" /> تعافٍ واستشفاء
                      </p>
                    ) : (
                      <div className="mt-2 flex gap-2">
                        <select
                          value={day.workout_id ?? ""}
                          onChange={(e) =>
                            void handleAssignDayWorkout(day, e.target.value)
                          }
                          className="min-h-[34px] flex-1 rounded-lg border border-white/15 bg-[#1A1F29] px-2 text-[11px] text-white"
                        >
                          {workouts.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.title}
                            </option>
                          ))}
                        </select>
                        {linked && (
                          <button
                            type="button"
                            onClick={() => setSelectedWorkoutId(linked.id)}
                            className="cursor-pointer rounded-lg border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-2.5 text-[11px] font-bold text-[#C8FF00]"
                          >
                            تحرير
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Add / Upsert Day */}
            <div className="space-y-2 border-t border-white/10 pt-3 text-xs">
              <p className="font-bold text-white">إضافة أو تعديل يوم</p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={newDayNum}
                  onChange={(e) => setNewDayNum(Number(e.target.value))}
                  className="font-numeric w-20 rounded-lg border border-white/15 bg-[#0E1117] px-2 py-1.5 text-white"
                />
                <label className="flex cursor-pointer items-center gap-1.5 text-white">
                  <input
                    type="checkbox"
                    checked={newDayIsRest}
                    onChange={(e) => setNewDayIsRest(e.target.checked)}
                    className="accent-[#C8FF00]"
                  />
                  راحة
                </label>
                {!newDayIsRest && (
                  <select
                    value={newDayWorkoutId}
                    onChange={(e) => setNewDayWorkoutId(e.target.value)}
                    className="min-w-[140px] flex-1 rounded-lg border border-white/15 bg-[#0E1117] px-2 py-1.5 text-white"
                  >
                    {workouts.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.title}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleAddDay()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#C8FF00] px-3 py-1.5 font-bold text-[#0E1117]"
                >
                  <Plus className="h-3.5 w-3.5" /> حفظ
                </button>
              </div>
            </div>
          </section>

          {/* Workout Editor: Warmup/Cooldown + Drag-and-Drop + 15/30/45m Durations */}
          <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5 lg:col-span-7">
            {!activeWorkout ? (
              <p className="py-16 text-center text-xs text-[#9CA3AF]">
                اختر يوماً تدريبياً لتعديل تمارينه ومدده الـ 15 و30 و45 دقيقة.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <h3 className="font-heading text-base font-bold text-white">
                      {activeWorkout.title}
                    </h3>
                    <p className="text-[11px] text-[#9CA3AF]">
                      اسحب التمارين لإعادة الترتيب واضبط إعدادات مدد 15 و30 و45 دقيقة.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#0E1117] px-3 py-2 text-xs font-semibold text-white hover:border-[#C8FF00]"
                  >
                    <Eye className="h-4 w-4 text-[#C8FF00]" />
                    معاينة الجلسة كاملة
                  </button>
                </div>

                {/* Warmup & Cooldown Binding */}
                <div className="grid grid-cols-1 gap-3 rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[#9CA3AF]">
                      قالب الإحماء المرتبط
                    </label>
                    <select
                      value={activeWorkout.warmup_routine_id ?? ""}
                      onChange={(e) =>
                        void handleSaveWorkoutRoutines({
                          warmup_routine_id: e.target.value || null,
                        })
                      }
                      className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-2.5 text-white"
                    >
                      <option value="">بدون</option>
                      {warmups.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[#9CA3AF]">
                      قالب التهدئة المرتبط
                    </label>
                    <select
                      value={activeWorkout.cooldown_routine_id ?? ""}
                      onChange={(e) =>
                        void handleSaveWorkoutRoutines({
                          cooldown_routine_id: e.target.value || null,
                        })
                      }
                      className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-2.5 text-white"
                    >
                      <option value="">بدون</option>
                      {cooldowns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={Boolean(activeWorkout.allow_skip_override)}
                      onChange={(e) =>
                        void handleSaveWorkoutRoutines({
                          allow_skip_override: e.target.checked,
                          skip_warmup: e.target.checked
                            ? activeWorkout.skip_warmup
                            : false,
                          skip_cooldown: e.target.checked
                            ? activeWorkout.skip_cooldown
                            : false,
                        })
                      }
                      className="accent-[#C8FF00]"
                    />
                    <span className="text-[11px] text-[#9CA3AF]">
                      قرار إداري صريح: السماح بتجاوز الإحماء أو التهدئة لهذه الجلسة فقط
                    </span>
                  </label>
                </div>

                {/* Duration Switcher 15 / 30 / 45 */}
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Clock className="h-4 w-4 text-[#C8FF00]" />
                    إعدادات نسخة المدة:
                  </span>
                  <div className="flex gap-1.5 rounded-xl border border-white/10 bg-[#0E1117] p-1">
                    {([15, 30, 45] as const).map((dur) => (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => setDurationTab(dur)}
                        className={`font-numeric min-h-[34px] cursor-pointer rounded-lg px-3.5 text-xs font-bold transition ${
                          durationTab === dur
                            ? "bg-[#C8FF00] text-[#0E1117]"
                            : "text-[#9CA3AF] hover:text-white"
                        }`}
                      >
                        {dur} دقيقة
                      </button>
                    ))}
                  </div>
                </div>

                {/* Drag & Drop + Up/Down Ordered Workout Exercises */}
                <div className="space-y-2.5">
                  {activeWorkoutConfigs.map((cfg, idx) => {
                    const ex = exerciseMap.get(cfg.exercise_id);
                    const enabledKey =
                      durationTab === 15
                        ? "enabled_in_15"
                        : durationTab === 30
                          ? "enabled_in_30"
                          : "enabled_in_45";
                    const setsKey =
                      durationTab === 15
                        ? "sets_15"
                        : durationTab === 30
                          ? "sets_30"
                          : "sets_45";
                    const repsKey =
                      durationTab === 15
                        ? "reps_15"
                        : durationTab === 30
                          ? "reps_30"
                          : "reps_45";
                    const durKey =
                      durationTab === 15
                        ? "duration_seconds_15"
                        : durationTab === 30
                          ? "duration_seconds_30"
                          : "duration_seconds_45";
                    const restSetKey =
                      durationTab === 15
                        ? "rest_between_sets_15"
                        : durationTab === 30
                          ? "rest_between_sets_30"
                          : "rest_between_sets_45";
                    const restExKey =
                      durationTab === 15
                        ? "rest_after_exercise_15"
                        : durationTab === 30
                          ? "rest_after_exercise_30"
                          : "rest_after_exercise_45";

                    return (
                      <div
                        key={cfg.id}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleDropConfig(idx)}
                        className="rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <GripVertical className="h-4 w-4 cursor-grab text-[#9CA3AF]" />
                            <span className="font-numeric rounded-md bg-[#1A1F29] px-2 py-0.5 font-bold text-[#C8FF00]">
                              {cfg.order_index}
                            </span>
                            <span className="font-bold text-white">
                              {ex?.name_ar || "تمرين"}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <label className="flex cursor-pointer items-center gap-1 text-[11px] text-[#9CA3AF]">
                              <input
                                type="checkbox"
                                checked={Boolean(cfg[enabledKey])}
                                onChange={(e) =>
                                  void handleUpdateConfigField(cfg, {
                                    [enabledKey]: e.target.checked,
                                  })
                                }
                                className="accent-[#C8FF00]"
                              />
                              مُفعّل في {durationTab}د
                            </label>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveConfig(idx, -1)}
                              className="cursor-pointer rounded border border-white/15 p-1 text-white disabled:opacity-30"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeWorkoutConfigs.length - 1}
                              onClick={() => handleMoveConfig(idx, 1)}
                              className="cursor-pointer rounded border border-white/15 p-1 text-white disabled:opacity-30"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveConfig(cfg.id)}
                              className="cursor-pointer rounded border border-red-500/30 bg-red-500/10 p-1 text-red-300"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {Boolean(cfg[enabledKey]) && (
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                            <div>
                              <label className="block text-[10px] text-[#9CA3AF]">
                                المجموعات
                              </label>
                              <input
                                type="number"
                                min={1}
                                value={cfg[setsKey]}
                                onChange={(e) =>
                                  void handleUpdateConfigField(cfg, {
                                    [setsKey]: Math.max(
                                      1,
                                      Number(e.target.value)
                                    ),
                                  })
                                }
                                className="font-numeric mt-0.5 w-full rounded-lg border border-white/15 bg-[#1A1F29] px-2 py-1 text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#9CA3AF]">
                                التكرارات
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={cfg[repsKey] ?? ""}
                                placeholder="—"
                                onChange={(e) =>
                                  void handleUpdateConfigField(cfg, {
                                    [repsKey]: e.target.value
                                      ? Number(e.target.value)
                                      : null,
                                  })
                                }
                                className="font-numeric mt-0.5 w-full rounded-lg border border-white/15 bg-[#1A1F29] px-2 py-1 text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#9CA3AF]">
                                مدة الأداء (ث)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={cfg[durKey] ?? ""}
                                placeholder="—"
                                onChange={(e) =>
                                  void handleUpdateConfigField(cfg, {
                                    [durKey]: e.target.value
                                      ? Number(e.target.value)
                                      : null,
                                  })
                                }
                                className="font-numeric mt-0.5 w-full rounded-lg border border-white/15 bg-[#1A1F29] px-2 py-1 text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#9CA3AF]">
                                راحة المجموعة
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={cfg[restSetKey]}
                                onChange={(e) =>
                                  void handleUpdateConfigField(cfg, {
                                    [restSetKey]: Math.max(
                                      0,
                                      Number(e.target.value)
                                    ),
                                  })
                                }
                                className="font-numeric mt-0.5 w-full rounded-lg border border-white/15 bg-[#1A1F29] px-2 py-1 text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#9CA3AF]">
                                راحة التمرين
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={cfg[restExKey]}
                                onChange={(e) =>
                                  void handleUpdateConfigField(cfg, {
                                    [restExKey]: Math.max(
                                      0,
                                      Number(e.target.value)
                                    ),
                                  })
                                }
                                className="font-numeric mt-0.5 w-full rounded-lg border border-white/15 bg-[#1A1F29] px-2 py-1 text-white"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Add Exercise From Central Library */}
                <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
                  <select
                    value={addExerciseId}
                    onChange={(e) => setAddExerciseId(e.target.value)}
                    className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                  >
                    {exercises
                      .filter(
                        (e) =>
                          e.category !== "warmup" && e.category !== "cooldown"
                      )
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name_ar} ({e.name_en || e.category})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleAddExerciseToWorkout()}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
                  >
                    <Plus className="h-4 w-4" />
                    ربط تمرين من المكتبة
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* Plan Edit Modal */}
      {planEditOpen && selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-bold text-white">
                تعديل الخطة: {selectedPlan.title}
              </h3>
              <button
                type="button"
                onClick={() => setPlanEditOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                اسم الخطة
              </label>
              <input
                type="text"
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                الهدف التدريبي
              </label>
              <input
                type="text"
                value={pGoal}
                onChange={(e) => setPGoal(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                التوزيع الأسبوعي
              </label>
              <input
                type="text"
                value={pSplit}
                onChange={(e) => setPSplit(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  الإحماء الافتراضي
                </label>
                <select
                  value={pWarmupId}
                  onChange={(e) => setPWarmupId(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  <option value="">بدون</option>
                  {warmups.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  التهدئة الافتراضية
                </label>
                <select
                  value={pCooldownId}
                  onChange={(e) => setPCooldownId(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  <option value="">بدون</option>
                  {cooldowns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex gap-5 text-xs text-white">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={pIsFree}
                  onChange={(e) => setPIsFree(e.target.checked)}
                  className="accent-[#C8FF00]"
                />
                خطة مجانية
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={pIsPublished}
                  onChange={(e) => setPIsPublished(e.target.checked)}
                  className="accent-[#C8FF00]"
                />
                مفعّلة ومنشورة
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePlan(false)}
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                حفظ التعديلات
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePlan(true)}
                className="min-h-[42px] cursor-pointer rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 text-xs font-bold text-[#C8FF00]"
              >
                نشر إصدار جديد (v{(selectedPlan.version ?? 1) + 1})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session Full Preview Modal */}
      {previewOpen && activeWorkout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-bold text-white">
                معاينة الجلسة ({durationTab} دقيقة)
              </h3>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-4 text-xs">
              <p className="font-bold text-[#C8FF00]">
                1. الإحماء:{" "}
                {warmups.find((w) => w.id === activeWorkout.warmup_routine_id)
                  ?.title || "غير محدد"}
              </p>
              <p className="font-bold text-white pt-1">
                2. التمارين الأساسية ({durationTab} دقيقة):
              </p>
              <ul className="space-y-1 text-[#9CA3AF]">
                {activeWorkoutConfigs
                  .filter((c) =>
                    durationTab === 15
                      ? c.enabled_in_15
                      : durationTab === 30
                        ? c.enabled_in_30
                        : c.enabled_in_45
                  )
                  .map((c) => (
                    <li key={c.id}>
                      • {exerciseMap.get(c.exercise_id)?.name_ar} —{" "}
                      {durationTab === 15
                        ? c.sets_15
                        : durationTab === 30
                          ? c.sets_30
                          : c.sets_45}{" "}
                      مجموعات
                    </li>
                  ))}
              </ul>
              <p className="font-bold text-sky-300 pt-1">
                3. التهدئة:{" "}
                {cooldowns.find(
                  (c) => c.id === activeWorkout.cooldown_routine_id
                )?.title || "غير محددة"}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
