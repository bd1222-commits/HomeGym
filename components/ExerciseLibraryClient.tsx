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
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [muscleFilter, setMuscleFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState<"all" | FitnessLevel>("all");
  const [equipmentFilter, setEquipmentFilter] = useState("all");
  const [safetyFilter, setSafetyFilter] = useState<"all" | SafetyTag>("all");
  const [selected, setSelected] = useState<Exercise | null>(null);

  const exerciseBySlug = useMemo(() => {
    const map = new Map<string, Exercise>();
    for (const ex of exercises) {
      if (ex.slug) map.set(ex.slug, ex);
    }
    return map;
  }, [exercises]);

  const categories = useMemo(() => {
    const labelMap: Record<string, string> = {
      ...CATEGORY_LABEL_MAP,
      fat_loss: "حرق الدهون",
      full_body: "الجسم الكامل",
      warmup: "الإحماء والحركة",
      cooldown: "التهدئة والإطالة",
    };
    const seen = new Set<string>();
    const list: Array<{ id: string; label: string }> = [];
    for (const ex of exercises) {
      const cat = ex.category?.trim();
      if (cat && !seen.has(cat)) {
        seen.add(cat);
        list.push({
          id: cat,
          label:
            labelMap[cat] ??
            CATEGORY_LABEL_MAP[cat as ExerciseCategory] ??
            cat,
        });
      }
    }
    if (list.length === 0) {
      return EXERCISE_CATEGORIES.map((c) => ({ id: c.id, label: c.label }));
    }
    return list;
  }, [exercises]);

  const getMuscleText = (e: Exercise): string => {
    if (Array.isArray(e.target_muscles) && e.target_muscles.length > 0) {
      return e.target_muscles.join("، ");
    }
    return e.target_muscle?.trim() || "";
  };

  const muscles = useMemo(() => {
    const set = new Set<string>();
    for (const e of exercises) {
      const m = getMuscleText(e);
      if (m) set.add(m);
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
      const muscleText = getMuscleText(e);
      if (muscleFilter !== "all" && muscleText !== muscleFilter) {
        return false;
      }
      const exLevel = e.level ?? e.difficulty ?? "beginner";
      if (
        levelFilter !== "all" &&
        exLevel !== "all" &&
        exLevel !== levelFilter
      ) {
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
          !(e.slug || "").toLowerCase().includes(q) &&
          !muscleText.toLowerCase().includes(q) &&
          !(
            e.instructions_ar ||
            e.description_ar ||
            e.instructions ||
            ""
          )
            .toLowerCase()
            .includes(q)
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
          <Dumbbell className="h-4 w-4" />
          مكتبة التمارين ({exercises.length})
        </span>
      </div>

      <section className="rounded-3xl border border-white/10 bg-[#161B22] p-5 space-y-3">
        <h1 className="font-heading text-xl font-bold text-white">
          مكتبة التمارين المنزلية
        </h1>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالعربي أو الإنجليزي أو بالعضلة..."
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="col-span-2 min-h-[38px] rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
          >
            <option value="all">كل الأقسام ({exercises.length})</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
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
          {filtered.map((ex) => {
            const catLabel =
              ex.category === "fat_loss"
                ? "حرق الدهون"
                : ex.category
                  ? CATEGORY_LABEL_MAP[ex.category] ?? ex.category
                  : null;
            const muscleLabel = getMuscleText(ex) || "الجسم بالكامل";
            const levelKey = ex.level ?? ex.difficulty ?? "beginner";
            const levelLabel =
              levelKey === "all"
                ? "جميع المستويات"
                : LEVEL_LABELS[levelKey as FitnessLevel] ?? levelKey;
            const volumeLabel = ex.default_reps_or_seconds
              ? `${ex.default_sets ?? 1} × ${ex.default_reps_or_seconds}`
              : ex.default_reps
                ? `${ex.default_sets ?? 3} × ${ex.default_reps} تكرار`
                : `${ex.default_duration_seconds ?? ex.work_seconds}ث عمل`;

            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => setSelected(ex)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-3xl border border-white/10 bg-[#161B22] p-4 text-right transition hover:border-[#C8FF00]/50"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    {catLabel && (
                      <span className="rounded-full bg-[#C8FF00]/15 px-2 py-0.5 font-bold text-[#C8FF00]">
                        {catLabel}
                      </span>
                    )}
                    <span className="rounded-full bg-[#0E1117] px-2 py-0.5 text-[#C8FF00]">
                      {muscleLabel}
                    </span>
                    <span className="rounded-full bg-[#0E1117] px-2 py-0.5 text-[#9CA3AF]">
                      {levelLabel}
                    </span>
                    {ex.warnings && (
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">
                        تنبيه سلامة
                      </span>
                    )}
                  </div>
                  <h2 className="font-heading text-base font-bold text-white">
                    {ex.name_ar}
                  </h2>
                  {ex.name_en && (
                    <p className="text-[11px] font-medium text-[#9CA3AF]">
                      {ex.name_en}
                    </p>
                  )}
                  <p className="font-numeric text-[11px] text-[#9CA3AF]">
                    <Clock className="inline h-3 w-3" /> {volumeLabel} • راحة{" "}
                    {ex.rest_seconds ?? 30}ث •{" "}
                    {ex.video_url ||
                    ex.media_url ||
                    (ex.video_status === "approved" && ex.video_storage_path)
                      ? "فيديو متاح"
                      : "بطاقة إرشادية جاهزة"}
                  </p>
                </div>
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0E1117] text-[#C8FF00]">
                  <Film className="h-4 w-4" />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Exercise Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4">
          <div className="my-6 w-full max-w-md rounded-3xl border border-white/15 bg-[#161B22] p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-heading text-lg font-bold text-white">
                  {selected.name_ar}
                </h3>
                {selected.name_en && (
                  <p className="text-xs text-[#9CA3AF]">{selected.name_en}</p>
                )}
              </div>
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
              instructions={
                selected.instructions_ar ||
                selected.description_ar ||
                selected.instructions
              }
              autoPlay
              trimStart={selected.video_trim_start}
              trimEnd={selected.video_trim_end}
              zoom={selected.video_zoom}
              offsetX={selected.video_offset_x}
              offsetY={selected.video_offset_y}
              statusLabel="اتبع التعليمات التالية — سيتم إضافة الفيديو قريباً"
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
                  {selected.category === "fat_loss"
                    ? "حرق الدهون"
                    : CATEGORY_LABEL_MAP[selected.category] ?? selected.category}
                </span>
              )}
              <span className="rounded-lg bg-[#0E1117] px-2.5 py-1 text-[#C8FF00]">
                العضلات: {getMuscleText(selected) || "الجسم بالكامل"}
              </span>
              <span className="rounded-lg bg-[#0E1117] px-2.5 py-1 text-white">
                المستوى:{" "}
                {(selected.level ?? selected.difficulty ?? "beginner") === "all"
                  ? "جميع المستويات"
                  : LEVEL_LABELS[
                      (selected.level ??
                        selected.difficulty ??
                        "beginner") as FitnessLevel
                    ]}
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

            {(selected.instructions_ar ||
              selected.description_ar ||
              selected.instructions) && (
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs">
                <p className="font-bold text-white">طريقة الأداء الصحيح</p>
                <p className="mt-1 leading-relaxed text-[#9CA3AF]">
                  {selected.instructions_ar ||
                    selected.description_ar ||
                    selected.instructions}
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

            {(selected.common_mistakes_ar || selected.common_mistakes) && (
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs">
                <p className="font-bold text-amber-300">أخطاء شائعة تجنبها</p>
                <p className="mt-1 leading-relaxed text-[#9CA3AF]">
                  {selected.common_mistakes_ar || selected.common_mistakes}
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

            {selected.safe_alternative_slug &&
              exerciseBySlug.get(selected.safe_alternative_slug) && (
                <div className="rounded-2xl border border-emerald-400/25 bg-emerald-400/10 p-3.5 text-xs space-y-2">
                  <p className="font-bold text-emerald-300">
                    البديل الآمن الأقل تأثيراً (بدون قفز)
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setSelected(
                        exerciseBySlug.get(selected.safe_alternative_slug!) ??
                          null
                      )
                    }
                    className="flex w-full cursor-pointer items-center justify-between rounded-xl bg-[#0E1117] px-3 py-2 text-right font-semibold text-[#C8FF00] transition-colors hover:bg-[#161B22]"
                  >
                    <span>
                      {
                        exerciseBySlug.get(selected.safe_alternative_slug)!
                          .name_ar
                      }
                    </span>
                    <span className="text-[11px] text-[#9CA3AF]">عرض ←</span>
                  </button>
                </div>
              )}

            {selected.alternatives && selected.alternatives.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 text-xs space-y-2">
                <p className="font-bold text-white">بدائل حركية مقترحة</p>
                {selected.alternatives.map((alt, i) => (
                  <div key={i} className="rounded-xl bg-[#161B22] p-2.5">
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
