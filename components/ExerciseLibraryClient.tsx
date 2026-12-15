"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Dumbbell,
  Film,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { ExerciseVideoFrame } from "@/components/ExerciseVideoFrame";
import { LEVEL_LABELS, SAFETY_TAG_LABELS } from "@/lib/onboarding";
import {
  CATEGORY_LABEL_MAP,
  EXERCISE_CATEGORIES,
} from "@/lib/training/constants";
import type {
  Exercise,
  ExerciseCategory,
  FitnessLevel,
  SafetyTag,
} from "@/types/database";

export function ExerciseLibraryClient({
  exercises,
  signedVideoRecord = {},
}: {
  exercises: Exercise[];
  signedVideoRecord?: Record<string, string>;
}) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | ExerciseCategory>("all");
  const [muscleFilter, setMuscleFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState<"all" | FitnessLevel>("all");
  const [equipmentFilter, setEquipmentFilter] = useState("all");
  const [safetyFilter, setSafetyFilter] = useState<"all" | SafetyTag>("all");
  const [selected, setSelected] = useState<Exercise | null>(null);

  const muscles = useMemo(() => {
    const set = new Set<string>();
    for (const e of exercises) {
      if (e.target_muscle?.trim()) set.add(e.target_muscle.trim());
    }
    return Array.from(set);
  }, [exercises]);

  const equipmentList = useMemo(() => {
    const set = new Set<string>();
    for (const e of exercises) {
      if (e.equipment?.trim()) set.add(e.equipment.trim());
    }
    return Array.from(set);
  }, [exercises]);

  const filtered = useMemo(() => {
    return exercises.filter((e) => {
      if (categoryFilter !== "all" && e.category !== categoryFilter) {
        return false;
      }
      if (muscleFilter !== "all" && e.target_muscle !== muscleFilter) {
        return false;
      }
      if (levelFilter !== "all" && (e.difficulty ?? "beginner") !== levelFilter) {
        return false;
      }
      if (equipmentFilter !== "all" && e.equipment !== equipmentFilter) {
        return false;
      }
      if (
        safetyFilter !== "all" &&
        !(e.safety_tags ?? []).includes(safetyFilter)
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !e.name_ar.toLowerCase().includes(q) &&
          !(e.name_en || "").toLowerCase().includes(q) &&
          !(e.target_muscle || "").toLowerCase().includes(q) &&
          !(e.description_ar || e.instructions || "").toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    categoryFilter,
    equipmentFilter,
    exercises,
    levelFilter,
    muscleFilter,
    safetyFilter,
    search,
  ]);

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
          <Dumbbell className="h-4 w-4" />
          مكتبة التمارين
        </span>
      </div>

      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 space-y-3">
        <h1 className="font-heading text-xl font-bold text-white">
          مكتبة التمارين المنزلية
        </h1>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث عن تمرين أو عضلة مستهدفة..."
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as "all" | ExerciseCategory)
            }
            className="col-span-2 min-h-[38px] rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
          >
            <option value="all">كل الفئات الأساسية ({exercises.length})</option>
            {EXERCISE_CATEGORIES.filter(
              (cat) => cat.id !== "warmup" && cat.id !== "cooldown"
            ).map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.order}. {cat.label}
              </option>
            ))}
          </select>

          <select
            value={muscleFilter}
            onChange={(e) => setMuscleFilter(e.target.value)}
            className="min-h-[38px] rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
          >
            <option value="all">كل العضلات</option>
            {muscles.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={levelFilter}
            onChange={(e) =>
              setLevelFilter(e.target.value as "all" | FitnessLevel)
            }
            className="min-h-[38px] rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
          >
            <option value="all">كل المستويات</option>
            <option value="beginner">مبتدئ</option>
            <option value="intermediate">متوسط</option>
            <option value="advanced">متقدم</option>
          </select>

          <select
            value={equipmentFilter}
            onChange={(e) => setEquipmentFilter(e.target.value)}
            className="min-h-[38px] rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
          >
            <option value="all">كل المعدات</option>
            {equipmentList.map((eq) => (
              <option key={eq} value={eq}>
                {eq}
              </option>
            ))}
          </select>

          <select
            value={safetyFilter}
            onChange={(e) =>
              setSafetyFilter(e.target.value as "all" | SafetyTag)
            }
            className="min-h-[38px] rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
          >
            <option value="all">كل خيارات السلامة</option>
            <option value="no_jumping">بدون قفز</option>
            <option value="knee_friendly">لطيف على الركبة</option>
            <option value="back_friendly">لطيف على الظهر</option>
            <option value="wrist_friendly">لطيف على المعصم</option>
          </select>
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-10 text-center text-xs text-[#9CA3AF]">
          لا توجد تمارين مطابقة لخيارات البحث الحالية.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => setSelected(ex)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 text-right transition hover:border-[#C8FF00]/50"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  {ex.category && (
                    <span className="rounded-full bg-[#C8FF00]/15 px-2 py-0.5 font-bold text-[#C8FF00]">
                      {CATEGORY_LABEL_MAP[ex.category] ?? ex.category}
                    </span>
                  )}
                  <span className="rounded-full bg-[#0E1117] px-2 py-0.5 text-[#C8FF00]">
                    {ex.target_muscle || "الجسم بالكامل"}
                  </span>
                  <span className="rounded-full bg-[#0E1117] px-2 py-0.5 text-[#9CA3AF]">
                    {LEVEL_LABELS[ex.difficulty ?? "beginner"]}
                  </span>
                  {ex.needs_household_item && (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">
                      أداة منزلية
                    </span>
                  )}
                  {ex.warnings && (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">
                      تنبيه سلامة
                    </span>
                  )}
                </div>
                <h2 className="font-heading text-base font-bold text-white">
                  {ex.name_ar}
                </h2>
                <p className="font-numeric text-[11px] text-[#9CA3AF]">
                  <Clock className="inline h-3 w-3" />{" "}
                  {ex.default_reps
                    ? `${ex.default_sets ?? 3} × ${ex.default_reps} تكرار`
                    : `${ex.default_duration_seconds ?? ex.work_seconds}ث عمل`}{" "}
                  •{" "}
                  {ex.video_url ||
                  ex.media_url ||
                  (ex.video_status === "approved" && ex.video_storage_path)
                    ? "فيديو متاح"
                    : "إرشادات نصية جاهزة"}
                </p>
              </div>
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0E1117] text-[#C8FF00]">
                <Film className="h-4 w-4" />
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Exercise Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4">
          <div className="my-6 w-full max-w-md rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                {selected.name_ar}
              </h3>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ExerciseVideoFrame
              src={
                selected.video_url ||
                selected.media_url ||
                (selected.video_status === "approved" &&
                selected.video_storage_path
                  ? signedVideoRecord[selected.video_storage_path] ?? null
                  : null)
              }
              title={selected.name_ar}
              autoPlay
              trimStart={selected.video_trim_start}
              trimEnd={selected.video_trim_end}
              zoom={selected.video_zoom}
              offsetX={selected.video_offset_x}
              offsetY={selected.video_offset_y}
              statusLabel="لم تتم إضافة فيديو معتمد لهذا التمرين بعد — اتبع خطوات التنفيذ التالية"
            />

            {selected.needs_household_item && (
              <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">
                أداة منزلية مطلوبة:{" "}
                {selected.household_item_note ||
                  "يتطلب أداة منزلية بسيطة ثابتة وآمنة"}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {selected.category && (
                <span className="rounded-lg bg-[#C8FF00]/15 px-2.5 py-1 font-bold text-[#C8FF00]">
                  {CATEGORY_LABEL_MAP[selected.category] ?? selected.category}
                </span>
              )}
              <span className="rounded-lg bg-[#0E1117] px-2.5 py-1 text-[#C8FF00]">
                العضلة: {selected.target_muscle || "الجسم بالكامل"}
              </span>
              <span className="rounded-lg bg-[#0E1117] px-2.5 py-1 text-white">
                المستوى: {LEVEL_LABELS[selected.difficulty ?? "beginner"]}
              </span>
              <span className="rounded-lg bg-[#0E1117] px-2.5 py-1 text-[#9CA3AF]">
                {selected.equipment || "وزن الجسم"}
              </span>
              {(selected.safety_tags ?? []).map((t) => (
                <span
                  key={t}
                  className="rounded-lg border border-white/10 bg-[#0E1117] px-2 py-1 text-[#9CA3AF]"
                >
                  {SAFETY_TAG_LABELS[t]}
                </span>
              ))}
            </div>

            {(selected.description_ar || selected.instructions) && (
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs">
                <p className="font-bold text-white">الأداء الصحيح</p>
                <p className="mt-1 leading-relaxed text-[#9CA3AF]">
                  {selected.description_ar || selected.instructions}
                </p>
              </div>
            )}

            {selected.execution_steps && selected.execution_steps.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs">
                <p className="font-bold text-white">خطوات التنفيذ</p>
                <ol className="mt-1.5 list-decimal space-y-1 pr-4 leading-relaxed text-[#9CA3AF]">
                  {selected.execution_steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </div>
            )}

            {selected.common_mistakes && (
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs">
                <p className="font-bold text-amber-300">أخطاء شائعة تجنبها</p>
                <p className="mt-1 leading-relaxed text-[#9CA3AF]">
                  {selected.common_mistakes}
                </p>
              </div>
            )}

            {selected.warnings && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
                <p className="flex items-center gap-1.5 font-bold text-amber-300">
                  <ShieldAlert className="h-4 w-4" />
                  تنبيهات السلامة
                </p>
                <p className="mt-1 leading-relaxed text-amber-100">
                  {selected.warnings}
                </p>
              </div>
            )}

            {selected.alternatives && selected.alternatives.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs space-y-2">
                <p className="font-bold text-white">بدائل حركية مقترحة</p>
                {selected.alternatives.map((alt, i) => (
                  <div key={i} className="rounded-xl bg-[#1A1F29] p-2.5">
                    <p className="font-semibold text-[#C8FF00]">{alt.name_ar}</p>
                    {alt.notes && (
                      <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                        {alt.notes}
                      </p>
                    )}
                  </div>
                ))}
                <p className="flex items-start gap-1 text-[10px] text-[#9CA3AF]">
                  <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                  البدائل إرشادية لحركة التمرين ولا تغني عن تقييم مختص عند وجود ألم أو إصابة.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
