"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Dumbbell,
  Flame,
  Loader2,
  Plus,
  Save,
  Trash2,
  Wind,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatSupabaseError } from "@/lib/training/storage";
import type {
  Exercise,
  ProgramDay,
  ProgramDayExercise,
  ProgramDayExerciseSection,
  ProgramDayType,
} from "@/types/database";

interface ProgramDayExercisesModalProps {
  programTitle: string;
  day: ProgramDay;
  exercises: Exercise[];
  dayExercises: ProgramDayExercise[];
  onClose: () => void;
  onDayUpdated: (updatedDay: ProgramDay) => void;
  onDayExercisesChanged: (
    programDayId: string,
    nextItems: ProgramDayExercise[]
  ) => void;
}

const DAY_TYPE_OPTIONS: Array<{ value: ProgramDayType; label: string }> = [
  { value: "training", label: "تدريب أساسي" },
  { value: "recovery", label: "تعافٍ ونشاط خفيف" },
  { value: "rest", label: "يوم راحة" },
  { value: "assessment", label: "تقييم التقدم" },
];

const SECTIONS: Array<{
  key: ProgramDayExerciseSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}> = [
  {
    key: "warmup",
    label: "1. الإحماء",
    icon: Flame,
    accentClass: "text-[#FF6B00]",
  },
  {
    key: "main",
    label: "2. التمرين الأساسي",
    icon: Dumbbell,
    accentClass: "text-[#C8FF00]",
  },
  {
    key: "cooldown",
    label: "3. التهدئة والإطالة",
    icon: Wind,
    accentClass: "text-sky-400",
  },
];

export function ProgramDayExercisesModal({
  programTitle,
  day,
  exercises,
  dayExercises,
  onClose,
  onDayUpdated,
  onDayExercisesChanged,
}: ProgramDayExercisesModalProps) {
  const [phaseName, setPhaseName] = useState(day.phase_name || "التأسيس");
  const [dayType, setDayType] = useState<ProgramDayType>(
    day.day_type ?? (day.is_rest_day ? "rest" : "training")
  );
  const [titleAr, setTitleAr] = useState(
    day.title_ar || day.title_override || `اليوم ${day.day_number}`
  );
  const [goalAr, setGoalAr] = useState(day.goal_ar || day.notes || "");
  const [estimatedMinutes, setEstimatedMinutes] = useState(
    day.estimated_minutes ?? 20
  );

  const [activeSection, setActiveSection] =
    useState<ProgramDayExerciseSection>("main");
  const [newExId, setNewExId] = useState<string>(
    exercises.find((e) => e.is_active !== false)?.id ?? ""
  );
  const [newSets, setNewSets] = useState(3);
  const [newRepsOrSec, setNewRepsOrSec] = useState("40 ثانية");
  const [newRestSec, setNewRestSec] = useState(30);

  const [savingMeta, setSavingMeta] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const exerciseMap = useMemo(
    () => new Map(exercises.map((e) => [e.id, e])),
    [exercises]
  );

  const sectionItems = useMemo(() => {
    return dayExercises
      .filter((item) => item.section === activeSection)
      .sort((a, b) => a.order_index - b.order_index);
  }, [dayExercises, activeSection]);

  const countsBySection = useMemo(() => {
    return {
      warmup: dayExercises.filter((i) => i.section === "warmup").length,
      main: dayExercises.filter((i) => i.section === "main").length,
      cooldown: dayExercises.filter((i) => i.section === "cooldown").length,
    };
  }, [dayExercises]);

  const selectableExercises = useMemo(() => {
    return exercises
      .filter((e) => e.status !== "archived")
      .sort((a, b) => {
        const aMatch =
          activeSection === "warmup"
            ? a.category === "warmup"
            : activeSection === "cooldown"
              ? a.category === "cooldown"
              : a.category !== "warmup" && a.category !== "cooldown";
        const bMatch =
          activeSection === "warmup"
            ? b.category === "warmup"
            : activeSection === "cooldown"
              ? b.category === "cooldown"
              : b.category !== "warmup" && b.category !== "cooldown";
        if (aMatch !== bMatch) return aMatch ? -1 : 1;
        return a.order_index - b.order_index;
      });
  }, [exercises, activeSection]);

  const handleSaveDayMeta = async () => {
    setErrorMsg(null);
    setFeedback(null);
    setSavingMeta(true);
    try {
      const supabase = createClient();
      const isRest = dayType === "rest";
      const mins = isRest ? 0 : Math.max(1, Number(estimatedMinutes) || 20);

      const { data: updatedDay, error } = await supabase
        .from("program_days")
        .update({
          phase_name: phaseName.trim() || "التأسيس",
          day_type: dayType,
          is_rest_day: isRest,
          title_ar: titleAr.trim() || `اليوم ${day.day_number}`,
          title_override: titleAr.trim() || null,
          goal_ar: goalAr.trim(),
          notes: goalAr.trim() || null,
          estimated_minutes: mins,
        })
        .eq("id", day.id)
        .select("*")
        .single();

      if (error) throw error;
      onDayUpdated(updatedDay as ProgramDay);
      setFeedback("تم حفظ بيانات اليوم والمرحلة بنجاح.");
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر حفظ بيانات اليوم."));
    } finally {
      setSavingMeta(false);
    }
  };

  const handleAddExerciseToSection = async () => {
    if (!newExId) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusyItemId("adding");
    try {
      const supabase = createClient();
      const nextOrder =
        sectionItems.reduce((m, i) => Math.max(m, i.order_index), 0) + 1;

      const { data: inserted, error } = await supabase
        .from("program_day_exercises")
        .insert({
          program_day_id: day.id,
          exercise_id: newExId,
          section: activeSection,
          order_index: nextOrder,
          sets: Math.max(1, Number(newSets) || 1),
          reps_or_seconds: newRepsOrSec.trim() || "40 ثانية",
          rest_seconds: Math.max(0, Number(newRestSec) || 0),
        })
        .select("*")
        .single();

      if (error) throw error;
      onDayExercisesChanged(day.id, [
        ...dayExercises,
        inserted as ProgramDayExercise,
      ]);
      setFeedback("تمت إضافة التمرين إلى القسم بنجاح.");
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر إضافة التمرين لليوم."));
    } finally {
      setBusyItemId(null);
    }
  };

  const handleUpdateSectionItem = async (
    item: ProgramDayExercise,
    patch: Partial<
      Pick<ProgramDayExercise, "sets" | "reps_or_seconds" | "rest_seconds">
    >
  ) => {
    setErrorMsg(null);
    setBusyItemId(item.id);
    try {
      const supabase = createClient();
      const { data: updated, error } = await supabase
        .from("program_day_exercises")
        .update({
          sets: Math.max(1, Number(patch.sets ?? item.sets) || 1),
          reps_or_seconds:
            (patch.reps_or_seconds ?? item.reps_or_seconds).trim() ||
            "40 ثانية",
          rest_seconds: Math.max(
            0,
            Number(patch.rest_seconds ?? item.rest_seconds) || 0
          ),
        })
        .eq("id", item.id)
        .select("*")
        .single();

      if (error) throw error;
      onDayExercisesChanged(
        day.id,
        dayExercises.map((row) =>
          row.id === item.id ? (updated as ProgramDayExercise) : row
        )
      );
      setFeedback("تم تحديث تفاصيل التمرين في هذا اليوم.");
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر تحديث التمرين."));
    } finally {
      setBusyItemId(null);
    }
  };

  const handleSwapOrder = async (
    itemA: ProgramDayExercise,
    itemB: ProgramDayExercise
  ) => {
    setErrorMsg(null);
    setBusyItemId(itemA.id);
    try {
      const supabase = createClient();
      const tempIndex = 9000 + itemA.order_index;

      const { error: e1 } = await supabase
        .from("program_day_exercises")
        .update({ order_index: tempIndex })
        .eq("id", itemA.id);
      if (e1) throw e1;

      const { error: e2 } = await supabase
        .from("program_day_exercises")
        .update({ order_index: itemA.order_index })
        .eq("id", itemB.id);
      if (e2) throw e2;

      const { error: e3 } = await supabase
        .from("program_day_exercises")
        .update({ order_index: itemB.order_index })
        .eq("id", itemA.id);
      if (e3) throw e3;

      onDayExercisesChanged(
        day.id,
        dayExercises.map((row) => {
          if (row.id === itemA.id) {
            return { ...row, order_index: itemB.order_index };
          }
          if (row.id === itemB.id) {
            return { ...row, order_index: itemA.order_index };
          }
          return row;
        })
      );
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر إعادة ترتيب التمرين."));
    } finally {
      setBusyItemId(null);
    }
  };

  const handleRemoveSectionItem = async (item: ProgramDayExercise) => {
    setErrorMsg(null);
    setBusyItemId(item.id);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("program_day_exercises")
        .delete()
        .eq("id", item.id);
      if (error) throw error;

      onDayExercisesChanged(
        day.id,
        dayExercises.filter((row) => row.id !== item.id)
      );
      setFeedback("تمت إزالة التمرين من هذا القسم.");
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر إزالة التمرين."));
    } finally {
      setBusyItemId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-3 sm:p-5">
      <div className="my-4 w-full max-w-3xl space-y-4 rounded-3xl border border-white/15 bg-[#161B22] p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <span className="font-numeric inline-block rounded-lg bg-[#C8FF00]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#C8FF00]">
              اليوم {day.day_number}
            </span>
            <h3 className="font-heading mt-1 text-lg font-extrabold text-white">
              إدارة تفاصيل وتمارين اليوم — {programTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Day Metadata Form */}
        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0E1117] p-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[#9CA3AF]">المرحلة</label>
              <input
                type="text"
                value={phaseName}
                onChange={(e) => setPhaseName(e.target.value)}
                className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#161B22] px-3 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#9CA3AF]">نوع اليوم</label>
              <select
                value={dayType}
                onChange={(e) => setDayType(e.target.value as ProgramDayType)}
                className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#161B22] px-2.5 text-white"
              >
                {DAY_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[#9CA3AF]">
                المدة المقدّرة (دقائق)
              </label>
              <input
                type="number"
                min={0}
                value={dayType === "rest" ? 0 : estimatedMinutes}
                disabled={dayType === "rest"}
                onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                className="font-numeric min-h-[38px] w-full rounded-xl border border-white/15 bg-[#161B22] px-3 text-white disabled:opacity-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[#9CA3AF]">عنوان اليوم</label>
              <input
                type="text"
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#161B22] px-3 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[#9CA3AF]">هدف / ملاحظة اليوم</label>
              <input
                type="text"
                value={goalAr}
                onChange={(e) => setGoalAr(e.target.value)}
                className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#161B22] px-3 text-white"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingMeta}
              onClick={() => void handleSaveDayMeta()}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 font-bold text-[#0E1117] disabled:opacity-60"
            >
              {savingMeta ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              حفظ بيانات اليوم
            </button>
          </div>
        </section>

        {feedback && (
          <div className="rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-3 py-2 text-xs text-[#C8FF00]">
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {errorMsg}
          </div>
        )}

        {/* Section Tabs: Warmup / Main / Cooldown */}
        <div className="grid grid-cols-3 gap-2">
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const active = activeSection === sec.key;
            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => setActiveSection(sec.key)}
                className={`flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl border px-2 text-xs font-bold transition ${
                  active
                    ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                    : "border-white/10 bg-[#0E1117] text-[#9CA3AF] hover:text-white"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "text-[#C8FF00]" : sec.accentClass}`} />
                <span className="truncate">{sec.label}</span>
                <span className="font-numeric rounded-md bg-white/10 px-1.5 py-0.5 text-[10px]">
                  {countsBySection[sec.key]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Add Exercise Row */}
        <div className="grid grid-cols-1 gap-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label className="mb-1 block text-[10px] text-[#9CA3AF]">
              إضافة تمرين للقسم
            </label>
            <select
              value={newExId}
              onChange={(e) => {
                const picked = exercises.find((ex) => ex.id === e.target.value);
                setNewExId(e.target.value);
                if (picked) {
                  setNewSets(picked.default_sets ?? 1);
                  setNewRepsOrSec(
                    picked.default_reps_or_seconds || "40 ثانية"
                  );
                  setNewRestSec(picked.rest_seconds ?? 30);
                }
              }}
              className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#161B22] px-2 text-white"
            >
              {selectableExercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name_ar} {ex.name_en ? `(${ex.name_en})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] text-[#9CA3AF]">
              المجموعات
            </label>
            <input
              type="number"
              min={1}
              value={newSets}
              onChange={(e) => setNewSets(Number(e.target.value))}
              className="font-numeric min-h-[38px] w-full rounded-xl border border-white/15 bg-[#161B22] px-2 text-white"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[10px] text-[#9CA3AF]">
              التكرارات أو الثواني
            </label>
            <input
              type="text"
              value={newRepsOrSec}
              onChange={(e) => setNewRepsOrSec(e.target.value)}
              placeholder="مثال: 40 ثانية أو 12 تكراراً"
              className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#161B22] px-2 text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] text-[#9CA3AF]">
              الراحة (ث)
            </label>
            <div className="flex gap-1.5">
              <input
                type="number"
                min={0}
                value={newRestSec}
                onChange={(e) => setNewRestSec(Number(e.target.value))}
                className="font-numeric min-h-[38px] w-full rounded-xl border border-white/15 bg-[#161B22] px-2 text-white"
              />
              <button
                type="button"
                disabled={busyItemId === "adding" || !newExId}
                onClick={() => void handleAddExerciseToSection()}
                className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#C8FF00] px-3 font-bold text-[#0E1117]"
                title="إضافة التمرين"
              >
                {busyItemId === "adding" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Ordered Exercise Rows */}
        <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
          {sectionItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-[#0E1117] p-6 text-center text-xs text-[#9CA3AF]">
              لا توجد تمارين مضافة في هذا القسم لهذا اليوم.
            </div>
          ) : (
            sectionItems.map((item, idx) => {
              const ex = exerciseMap.get(item.exercise_id);
              const isBusy = busyItemId === item.id;
              return (
                <DayExerciseRowEditor
                  key={item.id}
                  index={idx}
                  total={sectionItems.length}
                  item={item}
                  exercise={ex ?? null}
                  busy={isBusy}
                  onMoveUp={() =>
                    idx > 0 && void handleSwapOrder(item, sectionItems[idx - 1])
                  }
                  onMoveDown={() =>
                    idx < sectionItems.length - 1 &&
                    void handleSwapOrder(item, sectionItems[idx + 1])
                  }
                  onSave={(patch) => void handleUpdateSectionItem(item, patch)}
                  onDelete={() => void handleRemoveSectionItem(item)}
                />
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function DayExerciseRowEditor({
  index,
  total,
  item,
  exercise,
  busy,
  onMoveUp,
  onMoveDown,
  onSave,
  onDelete,
}: {
  index: number;
  total: number;
  item: ProgramDayExercise;
  exercise: Exercise | null;
  busy: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onSave: (patch: {
    sets: number;
    reps_or_seconds: string;
    rest_seconds: number;
  }) => void;
  onDelete: () => void;
}) {
  const [sets, setSets] = useState(item.sets);
  const [repsOrSeconds, setRepsOrSeconds] = useState(item.reps_or_seconds);
  const [restSeconds, setRestSeconds] = useState(item.rest_seconds);

  const dirty =
    sets !== item.sets ||
    repsOrSeconds !== item.reps_or_seconds ||
    restSeconds !== item.rest_seconds;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="font-numeric flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#161B22] font-bold text-[#C8FF00]">
          {index + 1}
        </span>
        <div className="min-w-0">
          <p className="truncate font-bold text-white">
            {exercise?.name_ar || "تمرين غير معروف"}
          </p>
          {exercise?.name_en && (
            <p className="truncate text-[10px] text-[#9CA3AF]">
              {exercise.name_en}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <input
          type="number"
          min={1}
          value={sets}
          onChange={(e) => setSets(Number(e.target.value))}
          title="المجموعات"
          className="font-numeric h-8 w-14 rounded-lg border border-white/15 bg-[#161B22] px-2 text-center text-white"
        />
        <span className="text-[#9CA3AF]">×</span>
        <input
          type="text"
          value={repsOrSeconds}
          onChange={(e) => setRepsOrSeconds(e.target.value)}
          title="التكرارات أو المدة"
          className="h-8 w-28 rounded-lg border border-white/15 bg-[#161B22] px-2 text-white"
        />
        <input
          type="number"
          min={0}
          value={restSeconds}
          onChange={(e) => setRestSeconds(Number(e.target.value))}
          title="الراحة بالثواني"
          className="font-numeric h-8 w-14 rounded-lg border border-white/15 bg-[#161B22] px-2 text-center text-white"
        />
        <span className="text-[10px] text-[#9CA3AF]">ث</span>

        {dirty && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onSave({ sets, reps_or_seconds: repsOrSeconds, rest_seconds: restSeconds })}
            title="حفظ التعديل"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-[#C8FF00] px-2.5 font-bold text-[#0E1117]"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
          </button>
        )}

        <button
          type="button"
          disabled={index === 0 || busy}
          onClick={onMoveUp}
          title="تحريك للأعلى"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 text-white disabled:opacity-30"
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={index === total - 1 || busy}
          onClick={onMoveDown}
          title="تحريك للأسفل"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 text-white disabled:opacity-30"
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDelete}
          title="إزالة التمرين"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
