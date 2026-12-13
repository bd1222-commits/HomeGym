"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { RESTRICTION_LABELS } from "@/lib/training/constants";
import { createClient } from "@/lib/supabase/client";
import type {
  CooldownRoutine,
  CooldownRoutineExercise,
  Exercise,
  ExerciseAlternativeRow,
  RestrictionType,
  TrainingSettings,
  WarmupRoutine,
  WarmupRoutineExercise,
} from "@/types/database";

interface TrainingRoutinesAndRestTabProps {
  mode: "warmup" | "cooldown" | "alternatives";
  exercises: Exercise[];
  initialWarmups: WarmupRoutine[];
  initialWarmupItems: WarmupRoutineExercise[];
  initialCooldowns: CooldownRoutine[];
  initialCooldownItems: CooldownRoutineExercise[];
  initialAlternatives: ExerciseAlternativeRow[];
  initialSettings: TrainingSettings | null;
}

export function TrainingRoutinesAndRestTab({
  mode,
  exercises,
  initialWarmups,
  initialWarmupItems,
  initialCooldowns,
  initialCooldownItems,
  initialAlternatives,
  initialSettings,
}: TrainingRoutinesAndRestTabProps) {
  const [warmups] = useState<WarmupRoutine[]>(initialWarmups);
  const [warmupItems, setWarmupItems] =
    useState<WarmupRoutineExercise[]>(initialWarmupItems);
  const [selectedWarmupId, setSelectedWarmupId] = useState(
    initialWarmups[0]?.id ?? ""
  );
  const [addWarmupExId, setAddWarmupExId] = useState(
    exercises.find((e) => e.category === "warmup")?.id ?? ""
  );

  const [cooldowns] = useState<CooldownRoutine[]>(initialCooldowns);
  const [cooldownItems, setCooldownItems] =
    useState<CooldownRoutineExercise[]>(initialCooldownItems);
  const [selectedCooldownId, setSelectedCooldownId] = useState(
    initialCooldowns[0]?.id ?? ""
  );
  const [addCooldownExId, setAddCooldownExId] = useState(
    exercises.find((e) => e.category === "cooldown")?.id ?? ""
  );

  // Alternatives state
  const [alternatives, setAlternatives] =
    useState<ExerciseAlternativeRow[]>(initialAlternatives);
  const [origId, setOrigId] = useState(
    exercises.find((e) => e.category !== "warmup" && e.category !== "cooldown")
      ?.id ?? ""
  );
  const [altId, setAltId] = useState(
    exercises.find((e) => e.category === "glutes_hamstrings")?.id ?? ""
  );
  const [restrictionType, setRestrictionType] =
    useState<RestrictionType>("knee");
  const [reasonAr, setReasonAr] = useState("");
  const [changeType, setChangeType] = useState<
    "easier_regression" | "movement_pattern_change"
  >("movement_pattern_change");

  // Rest & global settings state
  const [setRest, setSetRest] = useState(
    initialSettings?.default_set_rest_seconds ?? 45
  );
  const [exRest, setExRest] = useState(
    initialSettings?.default_exercise_rest_seconds ?? 30
  );
  const [warmupSec, setWarmupSec] = useState(
    initialSettings?.default_warmup_seconds ?? 300
  );
  const [cooldownSec, setCooldownSec] = useState(
    initialSettings?.default_cooldown_seconds ?? 240
  );

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const exerciseMap = useMemo(
    () => new Map(exercises.map((e) => [e.id, e])),
    [exercises]
  );

  const activeWarmupSteps = useMemo(
    () =>
      warmupItems
        .filter((i) => i.routine_id === selectedWarmupId)
        .sort((a, b) => a.order_index - b.order_index),
    [selectedWarmupId, warmupItems]
  );

  const warmupTotalSeconds = activeWarmupSteps.reduce(
    (sum, s) => sum + s.duration_seconds,
    0
  );

  const activeCooldownSteps = useMemo(
    () =>
      cooldownItems
        .filter((i) => i.routine_id === selectedCooldownId)
        .sort((a, b) => a.order_index - b.order_index),
    [cooldownItems, selectedCooldownId]
  );

  const cooldownTotalSeconds = activeCooldownSteps.reduce(
    (sum, s) => sum + s.duration_seconds,
    0
  );

  const handleUpdateWarmupStep = async (
    step: WarmupRoutineExercise,
    durationSeconds: number
  ) => {
    const safe = Math.max(10, durationSeconds);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("warmup_routine_exercises")
      .update({ duration_seconds: safe })
      .eq("id", step.id)
      .select("*")
      .single();
    if (!error && data) {
      setWarmupItems((prev) =>
        prev.map((i) =>
          i.id === step.id ? (data as WarmupRoutineExercise) : i
        )
      );
    }
  };

  const handleNormalizeWarmupTo300 = async () => {
    if (activeWarmupSteps.length === 0) return;
    const supabase = createClient();
    const per = Math.floor(300 / activeWarmupSteps.length);
    const rem = 300 - per * activeWarmupSteps.length;

    const updated: WarmupRoutineExercise[] = [];
    for (let i = 0; i < activeWarmupSteps.length; i++) {
      const targetSec = i === activeWarmupSteps.length - 1 ? per + rem : per;
      await supabase
        .from("warmup_routine_exercises")
        .update({ duration_seconds: targetSec })
        .eq("id", activeWarmupSteps[i].id);
      updated.push({ ...activeWarmupSteps[i], duration_seconds: targetSec });
    }
    setWarmupItems((prev) => [
      ...prev.filter((i) => i.routine_id !== selectedWarmupId),
      ...updated,
    ]);
    setFeedback("تم توزيع الإحماء على 300 ثانية (5 دقائق) بالضبط.");
  };

  const handleMoveWarmup = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= activeWarmupSteps.length) return;
    const a = activeWarmupSteps[idx];
    const b = activeWarmupSteps[target];
    const supabase = createClient();
    await supabase
      .from("warmup_routine_exercises")
      .update({ order_index: 999 })
      .eq("id", a.id);
    await supabase
      .from("warmup_routine_exercises")
      .update({ order_index: a.order_index })
      .eq("id", b.id);
    await supabase
      .from("warmup_routine_exercises")
      .update({ order_index: b.order_index })
      .eq("id", a.id);
    setWarmupItems((prev) =>
      prev.map((item) => {
        if (item.id === a.id) return { ...item, order_index: b.order_index };
        if (item.id === b.id) return { ...item, order_index: a.order_index };
        return item;
      })
    );
  };

  const handleAddWarmupStep = async () => {
    if (!selectedWarmupId || !addWarmupExId) return;
    const nextOrder =
      activeWarmupSteps.reduce((m, s) => Math.max(m, s.order_index), 0) + 1;
    const supabase = createClient();
    const { data, error } = await supabase
      .from("warmup_routine_exercises")
      .insert({
        routine_id: selectedWarmupId,
        exercise_id: addWarmupExId,
        order_index: nextOrder,
        duration_seconds: 40,
      })
      .select("*")
      .single();
    if (!error && data) {
      setWarmupItems((prev) => [...prev, data as WarmupRoutineExercise]);
    }
  };

  const handleRemoveWarmupStep = async (id: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("warmup_routine_exercises")
      .delete()
      .eq("id", id);
    if (!error) setWarmupItems((prev) => prev.filter((i) => i.id !== id));
  };

  const handleAddCooldownStep = async () => {
    if (!selectedCooldownId || !addCooldownExId) return;
    const nextOrder =
      activeCooldownSteps.reduce((m, s) => Math.max(m, s.order_index), 0) + 1;
    const supabase = createClient();
    const { data, error } = await supabase
      .from("cooldown_routine_exercises")
      .insert({
        routine_id: selectedCooldownId,
        exercise_id: addCooldownExId,
        order_index: nextOrder,
        duration_seconds: 45,
      })
      .select("*")
      .single();
    if (!error && data) {
      setCooldownItems((prev) => [...prev, data as CooldownRoutineExercise]);
    }
  };

  const handleUpdateCooldownStep = async (
    step: CooldownRoutineExercise,
    durationSeconds: number
  ) => {
    const safe = Math.max(15, durationSeconds);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("cooldown_routine_exercises")
      .update({ duration_seconds: safe })
      .eq("id", step.id)
      .select("*")
      .single();
    if (!error && data) {
      setCooldownItems((prev) =>
        prev.map((i) =>
          i.id === step.id ? (data as CooldownRoutineExercise) : i
        )
      );
    }
  };

  const handleRemoveCooldownStep = async (id: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("cooldown_routine_exercises")
      .delete()
      .eq("id", id);
    if (!error) setCooldownItems((prev) => prev.filter((i) => i.id !== id));
  };

  const handleAddAlternative = async () => {
    setErrorMsg(null);
    if (!origId || !altId || origId === altId) {
      setErrorMsg("اختر تمريناً أصلياً وبديلاً مختلفاً عنه.");
      return;
    }
    if (!reasonAr.trim()) {
      setErrorMsg("أدخل سبب الاستبدال بوضوح.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("exercise_alternatives")
        .upsert(
          {
            original_exercise_id: origId,
            alternative_exercise_id: altId,
            restriction_type: restrictionType,
            reason_ar: reasonAr.trim(),
            change_type: changeType,
            status: "active",
          },
          {
            onConflict:
              "original_exercise_id,alternative_exercise_id,restriction_type",
          }
        )
        .select("*")
        .single();
      if (error) throw error;
      const saved = data as ExerciseAlternativeRow;
      setAlternatives((prev) => {
        const exists = prev.some((a) => a.id === saved.id);
        return exists
          ? prev.map((a) => (a.id === saved.id ? saved : a))
          : [saved, ...prev];
      });
      setReasonAr("");
      setFeedback("تم ربط البديل الحركي بالقيد بنجاح.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر حفظ البديل.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAlternative = async (id: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("exercise_alternatives")
      .delete()
      .eq("id", id);
    if (!error) {
      setAlternatives((prev) => prev.filter((a) => a.id !== id));
    }
  };

  const handleSaveRestSettings = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("training_settings")
        .update({
          default_set_rest_seconds: Math.max(10, Number(setRest) || 45),
          default_exercise_rest_seconds: Math.max(10, Number(exRest) || 30),
          default_warmup_seconds: Math.max(60, Number(warmupSec) || 300),
          default_cooldown_seconds: Math.max(60, Number(cooldownSec) || 240),
          updated_at: new Date().toISOString(),
        })
        .eq("id", "default");
      if (error) throw error;
      setFeedback("تم حفظ إعدادات الراحة الافتراضية على مستوى النظام.");
    } finally {
      setSaving(false);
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

      {mode === "warmup" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            {warmups.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => setSelectedWarmupId(w.id)}
                className={`w-full cursor-pointer rounded-2xl border p-3.5 text-right text-xs transition ${
                  selectedWarmupId === w.id
                    ? "border-[#C8FF00] bg-[#1A1F29] text-white"
                    : "border-white/10 bg-[#1A1F29] text-[#9CA3AF]"
                }`}
              >
                <p className="font-heading font-bold text-white">{w.title}</p>
                {w.description && (
                  <p className="mt-1 text-[11px] text-[#9CA3AF]">
                    {w.description}
                  </p>
                )}
              </button>
            ))}
          </div>

          <div className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h3 className="font-heading flex items-center gap-1.5 text-base font-bold text-white">
                  <Flame className="h-4 w-4 text-[#FF6B00]" />
                  حركات قالب الإحماء
                </h3>
                <p className="font-numeric mt-0.5 text-xs text-[#9CA3AF]">
                  المجموع الحالي:{" "}
                  <strong
                    className={
                      warmupTotalSeconds === 300
                        ? "text-[#C8FF00]"
                        : "text-amber-300"
                    }
                  >
                    {warmupTotalSeconds} / 300 ثانية
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleNormalizeWarmupTo300()}
                className="cursor-pointer rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-3 py-2 text-xs font-bold text-[#C8FF00]"
              >
                ضبط المجموع إلى 300 ثانية (5 دقائق)
              </button>
            </div>

            <div className="space-y-2">
              {activeWarmupSteps.map((step, idx) => {
                const ex = exerciseMap.get(step.exercise_id);
                return (
                  <div
                    key={step.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0E1117] px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-numeric font-bold text-[#C8FF00]">
                        {step.order_index}
                      </span>
                      <div>
                        <p className="font-bold text-white">{ex?.name_ar}</p>
                        <p className="text-[10px] text-[#9CA3AF]">
                          {ex?.name_en}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={15}
                        max={120}
                        value={step.duration_seconds}
                        onChange={(e) =>
                          void handleUpdateWarmupStep(
                            step,
                            Number(e.target.value)
                          )
                        }
                        className="font-numeric w-16 rounded-lg border border-white/15 bg-[#1A1F29] px-2 py-1 text-center text-white"
                      />
                      <span className="text-[11px] text-[#9CA3AF]">ث</span>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => void handleMoveWarmup(idx, -1)}
                        className="cursor-pointer rounded border border-white/15 p-1 text-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeWarmupSteps.length - 1}
                        onClick={() => void handleMoveWarmup(idx, 1)}
                        className="cursor-pointer rounded border border-white/15 p-1 text-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveWarmupStep(step.id)}
                        className="cursor-pointer rounded border border-red-500/30 bg-red-500/10 p-1 text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex gap-2 border-t border-white/10 pt-3">
              <select
                value={addWarmupExId}
                onChange={(e) => setAddWarmupExId(e.target.value)}
                className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              >
                {exercises
                  .filter((e) => e.category === "warmup")
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name_ar} ({e.name_en})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={() => void handleAddWarmupStep()}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
              >
                <Plus className="h-4 w-4" /> إضافة حركة
              </button>
            </div>
          </div>
        </div>
      )}

      {mode === "cooldown" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            {cooldowns.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCooldownId(c.id)}
                className={`w-full cursor-pointer rounded-2xl border p-3.5 text-right text-xs transition ${
                  selectedCooldownId === c.id
                    ? "border-[#C8FF00] bg-[#1A1F29] text-white"
                    : "border-white/10 bg-[#1A1F29] text-[#9CA3AF]"
                }`}
              >
                <p className="font-heading font-bold text-white">{c.title}</p>
                <p className="mt-1 text-[11px] text-[#9CA3AF]">
                  العضلات: {c.target_muscles.join("، ")}
                </p>
              </button>
            ))}
          </div>

          <div className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5 lg:col-span-8">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-heading flex items-center gap-1.5 text-base font-bold text-white">
                <Sparkles className="h-4 w-4 text-sky-300" />
                حركات التهدئة والإطالة ({cooldownTotalSeconds} ثانية)
              </h3>
            </div>

            <div className="space-y-2">
              {activeCooldownSteps.map((step) => {
                const ex = exerciseMap.get(step.exercise_id);
                return (
                  <div
                    key={step.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0E1117] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-white">{ex?.name_ar}</p>
                      <p className="text-[10px] text-[#9CA3AF]">{ex?.name_en}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={15}
                        max={120}
                        value={step.duration_seconds}
                        onChange={(e) =>
                          void handleUpdateCooldownStep(
                            step,
                            Number(e.target.value)
                          )
                        }
                        className="font-numeric w-16 rounded-lg border border-white/15 bg-[#1A1F29] px-2 py-1 text-center text-white"
                      />
                      <span className="text-[11px] text-[#9CA3AF]">ث</span>
                      <button
                        type="button"
                        onClick={() => void handleRemoveCooldownStep(step.id)}
                        className="cursor-pointer rounded border border-red-500/30 bg-red-500/10 p-1 text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex gap-2 border-t border-white/10 pt-3">
              <select
                value={addCooldownExId}
                onChange={(e) => setAddCooldownExId(e.target.value)}
                className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              >
                {exercises
                  .filter((e) => e.category === "cooldown")
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name_ar} ({e.name_en})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={() => void handleAddCooldownStep()}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
              >
                <Plus className="h-4 w-4" /> إضافة إطالة
              </button>
            </div>
          </div>
        </div>
      )}

      {mode === "alternatives" && (
        <div className="space-y-6">
          {/* Global Rest Settings */}
          <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
            <h3 className="font-heading flex items-center gap-2 text-base font-bold text-white">
              <Clock className="h-4 w-4 text-[#C8FF00]" />
              إعدادات الراحة الافتراضية للنظام
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  بين مجموعات التمرين (ث)
                </label>
                <input
                  type="number"
                  min={10}
                  max={300}
                  value={setRest}
                  onChange={(e) => setSetRest(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  بين التمرين والتمرين (ث)
                </label>
                <input
                  type="number"
                  min={10}
                  max={300}
                  value={exRest}
                  onChange={(e) => setExRest(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  مدة الإحماء القياسية (ث)
                </label>
                <input
                  type="number"
                  min={60}
                  max={900}
                  value={warmupSec}
                  onChange={(e) => setWarmupSec(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  مدة التهدئة القياسية (ث)
                </label>
                <input
                  type="number"
                  min={60}
                  max={900}
                  value={cooldownSec}
                  onChange={(e) => setCooldownSec(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveRestSettings()}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              حفظ إعدادات الراحة
            </button>
          </section>

          {/* Add Alternative Rule */}
          <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
            <h3 className="font-heading flex items-center gap-2 text-base font-bold text-white">
              <ShieldAlert className="h-4 w-4 text-[#C8FF00]" />
              ربط بديل حركي بقيود المفاصل
            </h3>
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  التمرين الأصلي
                </label>
                <select
                  value={origId}
                  onChange={(e) => setOrigId(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  {exercises.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name_ar}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">نوع القيد</label>
                <select
                  value={restrictionType}
                  onChange={(e) =>
                    setRestrictionType(e.target.value as RestrictionType)
                  }
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  {Object.entries(RESTRICTION_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  التمرين البديل
                </label>
                <select
                  value={altId}
                  onChange={(e) => setAltId(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  {exercises.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name_ar}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  طبيعة البديل
                </label>
                <select
                  value={changeType}
                  onChange={(e) =>
                    setChangeType(
                      e.target.value as
                        | "easier_regression"
                        | "movement_pattern_change"
                    )
                  }
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  <option value="easier_regression">تخفيف أسهل</option>
                  <option value="movement_pattern_change">
                    تغيير نمط الحركة
                  </option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={reasonAr}
                onChange={(e) => setReasonAr(e.target.value)}
                placeholder="سبب الاستبدال (مثال: يتجنب تحميل المعصم بالانتقال للساعد)..."
                className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAddAlternative()}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
              >
                <Plus className="h-4 w-4" /> إضافة القاعدة
              </button>
            </div>

            <div className="space-y-2 pt-2">
              {alternatives.map((alt) => {
                const orig = exerciseMap.get(alt.original_exercise_id);
                const sub = exerciseMap.get(alt.alternative_exercise_id);
                return (
                  <div
                    key={alt.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0E1117] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-white">
                        {orig?.name_ar || "—"} ←{" "}
                        <span className="text-[#C8FF00]">
                          {sub?.name_ar || "—"}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                        القيد: {RESTRICTION_LABELS[alt.restriction_type]} •{" "}
                        {alt.change_type === "easier_regression"
                          ? "تخفيف أسهل"
                          : "تغيير نمط الحركة"}{" "}
                        • {alt.reason_ar}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteAlternative(alt.id)}
                      className="cursor-pointer rounded-lg border border-red-500/30 bg-red-500/10 p-1.5 text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
