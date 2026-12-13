"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarRange,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { LEVEL_LABELS, TRACK_SHORT_LABELS } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import type {
  FitnessLevel,
  Program,
  ProgramDay,
  Track,
  Workout,
} from "@/types/database";

interface ProgramsManagerClientProps {
  initialPrograms: Program[];
  initialDays: ProgramDay[];
  workouts: Workout[];
  enrollmentCounts: Record<string, number>;
}

export function ProgramsManagerClient({
  initialPrograms,
  initialDays,
  workouts,
  enrollmentCounts,
}: ProgramsManagerClientProps) {
  const [programs, setPrograms] = useState<Program[]>(initialPrograms);
  const [days, setDays] = useState<ProgramDay[]>(initialDays);
  const [counts, setCounts] =
    useState<Record<string, number>>(enrollmentCounts);
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(
    initialPrograms[0]?.id ?? null
  );

  const [search, setSearch] = useState("");
  const [trackFilter, setTrackFilter] = useState<"all" | Track>("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "published" | "draft"
  >("all");

  // Program Modal
  const [programModalOpen, setProgramModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [pTitle, setPTitle] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pTrack, setPTrack] = useState<Track>("muscle");
  const [pLevel, setPLevel] = useState<FitnessLevel>("beginner");
  const [pDuration, setPDuration] = useState(30);
  const [pThumbnail, setPThumbnail] = useState("");
  const [pIsFree, setPIsFree] = useState(false);
  const [pIsPublished, setPIsPublished] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);

  // Day Modal
  const [dayModalOpen, setDayModalOpen] = useState(false);
  const [editingDay, setEditingDay] = useState<ProgramDay | null>(null);
  const [dNumber, setDNumber] = useState(1);
  const [dIsRest, setDIsRest] = useState(false);
  const [dWorkoutId, setDWorkoutId] = useState("");
  const [dTitleOverride, setDTitleOverride] = useState("");
  const [dNotes, setDNotes] = useState("");

  // Preview & Delete
  const [previewProgram, setPreviewProgram] = useState<Program | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Program | null>(null);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const workoutMap = useMemo(() => {
    const map = new Map<string, Workout>();
    for (const w of workouts) map.set(w.id, w);
    return map;
  }, [workouts]);

  const filteredPrograms = useMemo(() => {
    return programs.filter((p) => {
      if (trackFilter !== "all" && p.track !== trackFilter) return false;
      if (statusFilter === "published" && !p.is_published) return false;
      if (statusFilter === "draft" && p.is_published) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !p.title.toLowerCase().includes(q) &&
          !(p.description || "").toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [programs, search, statusFilter, trackFilter]);

  const selectedProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) ?? null,
    [programs, selectedProgramId]
  );

  const selectedProgramDays = useMemo(() => {
    if (!selectedProgramId) return [];
    return days
      .filter((d) => d.program_id === selectedProgramId)
      .sort((a, b) => a.day_number - b.day_number);
  }, [days, selectedProgramId]);

  const openCreateProgram = () => {
    setEditingProgram(null);
    setPTitle("");
    setPDesc("");
    setPTrack("muscle");
    setPLevel("beginner");
    setPDuration(30);
    setPThumbnail("");
    setPIsFree(false);
    setPIsPublished(false);
    setErrorMsg(null);
    setProgramModalOpen(true);
  };

  const openEditProgram = (prog: Program) => {
    setEditingProgram(prog);
    setPTitle(prog.title);
    setPDesc(prog.description ?? "");
    setPTrack(prog.track);
    setPLevel(prog.level);
    setPDuration(prog.duration_days);
    setPThumbnail(prog.thumbnail_url ?? "");
    setPIsFree(prog.is_free);
    setPIsPublished(prog.is_published);
    setErrorMsg(null);
    setProgramModalOpen(true);
  };

  const handleUploadThumbnail = async (file: File) => {
    setUploadingThumb(true);
    setErrorMsg(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("folder", "programs");
      const res = await fetch("/api/admin/r2-upload", {
        method: "POST",
        body: form,
      });
      const json = (await res.json()) as {
        url?: string;
        publicUrl?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.message || json.error || "تعذر رفع الصورة.");
        return;
      }
      setPThumbnail(json.publicUrl || json.url || "");
    } finally {
      setUploadingThumb(false);
    }
  };

  const handleSaveProgram = async () => {
    setErrorMsg(null);
    if (!pTitle.trim()) {
      setErrorMsg("أدخل اسم البرنامج.");
      return;
    }
    const dur = Math.min(365, Math.max(1, Number(pDuration) || 30));
    setSaving(true);
    try {
      const supabase = createClient();
      const payload = {
        title: pTitle.trim(),
        description: pDesc.trim() || null,
        track: pTrack,
        level: pLevel,
        duration_days: dur,
        thumbnail_url: pThumbnail.trim() || null,
        is_free: pIsFree,
        is_published: pIsPublished,
        updated_at: new Date().toISOString(),
      };

      if (editingProgram) {
        const { data, error } = await supabase
          .from("programs")
          .update(payload)
          .eq("id", editingProgram.id)
          .select("*")
          .single();
        if (error) throw error;

        const updated = data as Program;
        setPrograms((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        await supabase.rpc("admin_write_audit_log", {
          p_action: "update_program",
          p_entity_type: "program",
          p_entity_id: updated.id,
          p_old_values: { title: editingProgram.title, is_published: editingProgram.is_published },
          p_new_values: payload,
        });
        setFeedback("تم تحديث البرنامج بنجاح.");
      } else {
        const { data, error } = await supabase
          .from("programs")
          .insert(payload)
          .select("*")
          .single();
        if (error) throw error;

        const created = data as Program;
        setPrograms((prev) => [created, ...prev]);
        setSelectedProgramId(created.id);
        await supabase.rpc("admin_write_audit_log", {
          p_action: "create_program",
          p_entity_type: "program",
          p_entity_id: created.id,
          p_old_values: null,
          p_new_values: payload,
        });
        setFeedback("تم إنشاء البرنامج الجديد بنجاح.");
      }

      setProgramModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر حفظ البرنامج.");
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (prog: Program) => {
    const supabase = createClient();
    const nextState = !prog.is_published;
    const { error } = await supabase
      .from("programs")
      .update({
        is_published: nextState,
        updated_at: new Date().toISOString(),
      })
      .eq("id", prog.id);
    if (!error) {
      setPrograms((prev) =>
        prev.map((p) =>
          p.id === prog.id ? { ...p, is_published: nextState } : p
        )
      );
      await supabase.rpc("admin_write_audit_log", {
        p_action: nextState ? "publish_program" : "unpublish_program",
        p_entity_type: "program",
        p_entity_id: prog.id,
        p_old_values: { is_published: prog.is_published },
        p_new_values: { is_published: nextState },
      });
      setFeedback(
        nextState ? "تم نشر البرنامج للمستخدمين." : "تم إرجاع البرنامج إلى المسودة."
      );
    }
  };

  const handleDuplicateProgram = async (prog: Program) => {
    setSaving(true);
    try {
      const supabase = createClient();
      const { data: copyProg, error } = await supabase
        .from("programs")
        .insert({
          title: `${prog.title} (نسخة)`,
          description: prog.description,
          track: prog.track,
          level: prog.level,
          duration_days: prog.duration_days,
          thumbnail_url: prog.thumbnail_url,
          is_free: prog.is_free,
          is_published: false,
        })
        .select("*")
        .single();
      if (error) throw error;

      const created = copyProg as Program;
      const sourceDays = days.filter((d) => d.program_id === prog.id);
      let createdDays: ProgramDay[] = [];
      if (sourceDays.length > 0) {
        const { data: insertedDays } = await supabase
          .from("program_days")
          .insert(
            sourceDays.map((d) => ({
              program_id: created.id,
              day_number: d.day_number,
              workout_id: d.is_rest_day ? null : d.workout_id,
              is_rest_day: d.is_rest_day,
              title_override: d.title_override,
              notes: d.notes,
            }))
          )
          .select("*");
        createdDays = (insertedDays ?? []) as ProgramDay[];
      }

      setPrograms((prev) => [created, ...prev]);
      setDays((prev) => [...prev, ...createdDays]);
      setSelectedProgramId(created.id);
      await supabase.rpc("admin_write_audit_log", {
        p_action: "duplicate_program",
        p_entity_type: "program",
        p_entity_id: created.id,
        p_old_values: { source_program_id: prog.id },
        p_new_values: { title: created.title },
      });
      setFeedback("تم نسخ البرنامج مع أيامه كمسودة جديدة.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProgram = async (prog: Program) => {
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("programs")
        .delete()
        .eq("id", prog.id);
      if (error) throw error;

      setPrograms((prev) => prev.filter((p) => p.id !== prog.id));
      setDays((prev) => prev.filter((d) => d.program_id !== prog.id));
      const nextCounts = { ...counts };
      delete nextCounts[prog.id];
      setCounts(nextCounts);

      if (selectedProgramId === prog.id) {
        setSelectedProgramId(null);
      }

      await supabase.rpc("admin_write_audit_log", {
        p_action: "delete_program",
        p_entity_type: "program",
        p_entity_id: prog.id,
        p_old_values: { title: prog.title },
        p_new_values: null,
      });

      setDeleteTarget(null);
      setFeedback("تم حذف البرنامج بنجاح.");
    } finally {
      setSaving(false);
    }
  };

  const openAddDay = () => {
    if (!selectedProgram) return;
    const maxDay = selectedProgramDays.reduce(
      (max, d) => Math.max(max, d.day_number),
      0
    );
    setEditingDay(null);
    setDNumber(maxDay + 1);
    setDIsRest(false);
    setDWorkoutId(
      workouts.find((w) => w.track === selectedProgram.track)?.id ??
        workouts[0]?.id ??
        ""
    );
    setDTitleOverride("");
    setDNotes("");
    setErrorMsg(null);
    setDayModalOpen(true);
  };

  const openEditDay = (day: ProgramDay) => {
    setEditingDay(day);
    setDNumber(day.day_number);
    setDIsRest(day.is_rest_day);
    setDWorkoutId(day.workout_id ?? "");
    setDTitleOverride(day.title_override ?? "");
    setDNotes(day.notes ?? "");
    setErrorMsg(null);
    setDayModalOpen(true);
  };

  const handleSaveDay = async () => {
    if (!selectedProgram) return;
    setErrorMsg(null);
    const num = Math.max(1, Number(dNumber) || 1);
    if (!dIsRest && !dWorkoutId) {
      setErrorMsg("اختر جلسة تدريبية أو فعّل خيار يوم راحة.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const payload = {
        program_id: selectedProgram.id,
        day_number: num,
        workout_id: dIsRest ? null : dWorkoutId,
        is_rest_day: dIsRest,
        title_override: dTitleOverride.trim() || null,
        notes: dNotes.trim() || null,
      };

      if (editingDay) {
        const { data, error } = await supabase
          .from("program_days")
          .update(payload)
          .eq("id", editingDay.id)
          .select("*")
          .single();
        if (error) throw error;
        const updated = data as ProgramDay;
        setDays((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      } else {
        const { data, error } = await supabase
          .from("program_days")
          .upsert(payload, { onConflict: "program_id,day_number" })
          .select("*")
          .single();
        if (error) throw error;
        const created = data as ProgramDay;
        setDays((prev) => {
          const exists = prev.some((d) => d.id === created.id);
          return exists
            ? prev.map((d) => (d.id === created.id ? created : d))
            : [...prev, created];
        });
      }

      setDayModalOpen(false);
      setFeedback("تم حفظ يوم البرنامج.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر حفظ يوم البرنامج."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSwapDays = async (dayA: ProgramDay, dayB: ProgramDay) => {
    const supabase = createClient();
    const tempDay = 9999;
    await supabase
      .from("program_days")
      .update({ day_number: tempDay })
      .eq("id", dayA.id);
    await supabase
      .from("program_days")
      .update({ day_number: dayA.day_number })
      .eq("id", dayB.id);
    await supabase
      .from("program_days")
      .update({ day_number: dayB.day_number })
      .eq("id", dayA.id);

    setDays((prev) =>
      prev.map((d) => {
        if (d.id === dayA.id) return { ...d, day_number: dayB.day_number };
        if (d.id === dayB.id) return { ...d, day_number: dayA.day_number };
        return d;
      })
    );
  };

  const handleDeleteDay = async (dayId: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("program_days")
      .delete()
      .eq("id", dayId);
    if (!error) {
      setDays((prev) => prev.filter((d) => d.id !== dayId));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            إدارة البرامج التدريبية
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            إنشاء وتعديل البرامج المتعددة، ربط الجلسات بالأيام، تحديد أيام الراحة، ومعاينة البرامج قبل النشر.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateProgram}
          className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
        >
          <Plus className="h-4 w-4" />
          إنشاء برنامج جديد
        </button>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          {feedback}
        </div>
      )}

      {/* Filters */}
      <section className="grid grid-cols-1 gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 md:grid-cols-12">
        <div className="relative md:col-span-6">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث في البرامج..."
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={trackFilter}
            onChange={(e) => setTrackFilter(e.target.value as "all" | Track)}
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
          >
            <option value="all">كل المسارات</option>
            <option value="muscle">بناء العضلات</option>
            <option value="fat_loss">التخسيس</option>
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as "all" | "published" | "draft"
              )
            }
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
          >
            <option value="all">كل الحالات</option>
            <option value="published">منشور</option>
            <option value="draft">مسودة</option>
          </select>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Programs List */}
        <div className="space-y-3 lg:col-span-5">
          {filteredPrograms.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-8 text-center text-xs text-[#9CA3AF]">
              لا توجد برامج مطابقة.
            </div>
          ) : (
            filteredPrograms.map((prog) => {
              const selected = prog.id === selectedProgramId;
              const enrolled = counts[prog.id] ?? 0;
              return (
                <div
                  key={prog.id}
                  className={`rounded-3xl border p-4 transition ${
                    selected
                      ? "border-[#C8FF00] bg-[#1A1F29]"
                      : "border-white/10 bg-[#1A1F29] hover:border-white/25"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedProgramId(prog.id)}
                    className="w-full cursor-pointer text-right"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              prog.is_published
                                ? "bg-[#C8FF00]/15 text-[#C8FF00]"
                                : "bg-white/10 text-[#9CA3AF]"
                            }`}
                          >
                            {prog.is_published ? "منشور" : "مسودة"}
                          </span>
                          <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-white">
                            {TRACK_SHORT_LABELS[prog.track]} •{" "}
                            {LEVEL_LABELS[prog.level]}
                          </span>
                          <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-[#9CA3AF]">
                            {prog.is_free ? "مجاني" : "PRO"}
                          </span>
                        </div>
                        <h3 className="font-heading mt-2 text-base font-bold text-white">
                          {prog.title}
                        </h3>
                      </div>
                      <span className="font-numeric shrink-0 rounded-xl bg-[#0E1117] px-2.5 py-1 text-xs font-bold text-[#C8FF00]">
                        {prog.duration_days} يوم
                      </span>
                    </div>
                    {prog.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-[#9CA3AF]">
                        {prog.description}
                      </p>
                    )}
                    <p className="font-numeric mt-2 text-[11px] text-[#9CA3AF]">
                      المشتركون في البرنامج: {enrolled}
                    </p>
                  </button>

                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/10 pt-3">
                    <button
                      type="button"
                      onClick={() => openEditProgram(prog)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-2.5 py-1.5 text-[11px] text-white hover:border-[#C8FF00]"
                    >
                      <Edit3 className="h-3 w-3" />
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewProgram(prog)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-2.5 py-1.5 text-[11px] text-white hover:border-[#C8FF00]"
                    >
                      <Eye className="h-3 w-3" />
                      معاينة
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTogglePublish(prog)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-2.5 py-1.5 text-[11px] text-white hover:border-[#C8FF00]"
                    >
                      {prog.is_published ? (
                        <>
                          <EyeOff className="h-3 w-3" /> إخفاء
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3 w-3" /> نشر
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDuplicateProgram(prog)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-2.5 py-1.5 text-[11px] text-white hover:border-[#C8FF00]"
                    >
                      <Copy className="h-3 w-3" />
                      نسخ
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(prog)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                      حذف
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Program Days Builder */}
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 lg:col-span-7">
          {!selectedProgram ? (
            <div className="flex h-64 flex-col items-center justify-center text-center text-xs text-[#9CA3AF]">
              <CalendarRange className="mb-2 h-8 w-8 opacity-50" />
              اختر برنامجاً من القائمة لعرض وترتيب أيامه وجلساته.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <h2 className="font-heading text-lg font-bold text-white">
                    أيام البرنامج: {selectedProgram.title}
                  </h2>
                  <p className="text-[11px] text-[#9CA3AF]">
                    المدة المقررة:{" "}
                    <span className="font-numeric text-white">
                      {selectedProgram.duration_days}
                    </span>{" "}
                    يوماً • المضافة حالياً:{" "}
                    <span className="font-numeric text-[#C8FF00]">
                      {selectedProgramDays.length}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={openAddDay}
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-3.5 text-xs font-bold text-[#0E1117]"
                >
                  <Plus className="h-4 w-4" />
                  إضافة يوم / راحة
                </button>
              </div>

              {selectedProgramDays.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#9CA3AF]">
                  لم تتم إضافة أيام لهذا البرنامج بعد. أضف اليوم الأول أو يوم راحة.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedProgramDays.map((day, idx) => {
                    const linkedWorkout = day.workout_id
                      ? workoutMap.get(day.workout_id)
                      : null;
                    return (
                      <div
                        key={day.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E1117] px-4 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-numeric flex h-9 w-9 items-center justify-center rounded-xl bg-[#1A1F29] text-xs font-bold text-[#C8FF00]">
                            {day.day_number}
                          </span>
                          <div>
                            <p className="text-xs font-bold text-white">
                              {day.is_rest_day
                                ? day.title_override || "يوم راحة واستشفاء"
                                : day.title_override ||
                                  linkedWorkout?.title ||
                                  "جلسة غير مرتبطة"}
                            </p>
                            <p className="text-[11px] text-[#9CA3AF]">
                              {day.is_rest_day
                                ? "راحة"
                                : linkedWorkout
                                  ? `${linkedWorkout.duration_minutes} دقيقة • ${LEVEL_LABELS[linkedWorkout.level]}`
                                  : "اختر جلسة"}
                              {day.notes ? ` • ${day.notes}` : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              void handleSwapDays(
                                day,
                                selectedProgramDays[idx - 1]
                              )
                            }
                            title="تقديم للأعلى"
                            className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-white disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === selectedProgramDays.length - 1}
                            onClick={() =>
                              void handleSwapDays(
                                day,
                                selectedProgramDays[idx + 1]
                              )
                            }
                            title="تأخير للأسفل"
                            className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-white disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditDay(day)}
                            className="cursor-pointer rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-white hover:border-[#C8FF00]"
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteDay(day.id)}
                            className="cursor-pointer rounded-lg border border-red-500/30 bg-red-500/10 p-1.5 text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Program Modal */}
      {programModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                {editingProgram ? "تعديل البرنامج" : "إنشاء برنامج جديد"}
              </h3>
              <button
                type="button"
                onClick={() => setProgramModalOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                اسم البرنامج
              </label>
              <input
                type="text"
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">الوصف</label>
              <textarea
                rows={3}
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-3 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  المسار
                </label>
                <select
                  value={pTrack}
                  onChange={(e) => setPTrack(e.target.value as Track)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                >
                  <option value="muscle">بناء العضلات</option>
                  <option value="fat_loss">التخسيس</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  المستوى
                </label>
                <select
                  value={pLevel}
                  onChange={(e) => setPLevel(e.target.value as FitnessLevel)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                >
                  <option value="beginner">مبتدئ</option>
                  <option value="intermediate">متوسط</option>
                  <option value="advanced">متقدم</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  المدة (أيام)
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={pDuration}
                  onChange={(e) => setPDuration(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                صورة الغلاف (رابط Cloudflare R2 أو رفع مباشر)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  dir="ltr"
                  value={pThumbnail}
                  onChange={(e) => setPThumbnail(e.target.value)}
                  placeholder="https://..."
                  className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                />
                <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white hover:border-[#C8FF00]">
                  {uploadingThumb ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  رفع
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadThumbnail(f);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1 text-xs text-white">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={pIsFree}
                  onChange={(e) => setPIsFree(e.target.checked)}
                  className="h-4 w-4 accent-[#C8FF00]"
                />
                برنامج مجاني للجميع
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={pIsPublished}
                  onChange={(e) => setPIsPublished(e.target.checked)}
                  className="h-4 w-4 accent-[#C8FF00]"
                />
                منشور للمستخدمين (إزالة التحديد يحفظه كمسودة)
              </label>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveProgram}
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingProgram ? "حفظ التعديلات" : "حفظ البرنامج"}
              </button>
              <button
                type="button"
                onClick={() => setProgramModalOpen(false)}
                className="min-h-[42px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Day Modal */}
      {dayModalOpen && selectedProgram && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                {editingDay ? "تعديل اليوم" : "إضافة يوم للبرنامج"}
              </h3>
              <button
                type="button"
                onClick={() => setDayModalOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  رقم اليوم
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={dNumber}
                  onChange={(e) => setDNumber(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 self-end pb-2 text-xs text-white">
                <input
                  type="checkbox"
                  checked={dIsRest}
                  onChange={(e) => setDIsRest(e.target.checked)}
                  className="h-4 w-4 accent-[#C8FF00]"
                />
                يوم راحة
              </label>
            </div>

            {!dIsRest && (
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  الجلسة التدريبية المرتبطة
                </label>
                <select
                  value={dWorkoutId}
                  onChange={(e) => setDWorkoutId(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                >
                  <option value="">اختر جلسة...</option>
                  {workouts.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title} ({TRACK_SHORT_LABELS[w.track]} • اليوم{" "}
                      {w.day_number})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                عنوان مخصص (اختياري)
              </label>
              <input
                type="text"
                value={dTitleOverride}
                onChange={(e) => setDTitleOverride(e.target.value)}
                placeholder={
                  dIsRest ? "يوم راحة وإطالة خفيفة" : "يستخدم عنوان الجلسة افتراضياً"
                }
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                ملاحظات لليوم (اختياري)
              </label>
              <input
                type="text"
                value={dNotes}
                onChange={(e) => setDNotes(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveDay}
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                حفظ اليوم
              </button>
              <button
                type="button"
                onClick={() => setDayModalOpen(false)}
                className="min-h-[42px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewProgram && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                معاينة البرنامج قبل النشر
              </h3>
              <button
                type="button"
                onClick={() => setPreviewProgram(null)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-[#C8FF00]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#C8FF00]">
                  {TRACK_SHORT_LABELS[previewProgram.track]}
                </span>
                <span className="font-numeric text-xs text-[#9CA3AF]">
                  {previewProgram.duration_days} يوماً
                </span>
              </div>
              <h4 className="font-heading text-lg font-bold text-white">
                {previewProgram.title}
              </h4>
              <p className="text-xs text-[#9CA3AF]">
                {previewProgram.description || "بدون وصف."}
              </p>
              <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pt-2 border-t border-white/10">
                {days
                  .filter((d) => d.program_id === previewProgram.id)
                  .sort((a, b) => a.day_number - b.day_number)
                  .map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between rounded-xl bg-[#1A1F29] px-3 py-2 text-xs"
                    >
                      <span className="font-numeric font-bold text-[#C8FF00]">
                        اليوم {d.day_number}
                      </span>
                      <span className="text-white">
                        {d.is_rest_day
                          ? d.title_override || "يوم راحة"
                          : d.title_override ||
                            (d.workout_id
                              ? workoutMap.get(d.workout_id)?.title
                              : "جلسة")}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-red-500/30 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center gap-2 text-red-300">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-heading text-base font-bold text-white">
                تأكيد حذف البرنامج
              </h3>
            </div>
            <p className="text-xs text-[#9CA3AF]">
              سيتم حذف البرنامج{" "}
              <strong className="text-white">{deleteTarget.title}</strong> مع
              جميع أيامه المرتبطة (المسجلون فيه حالياً:{" "}
              <strong className="font-numeric text-amber-300">
                {counts[deleteTarget.id] ?? 0}
              </strong>
              ). لن تتأثر سجلات التمارين التاريخية المكتملة.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDeleteProgram(deleteTarget)}
                className="min-h-[40px] flex-1 cursor-pointer rounded-xl bg-red-500 text-xs font-bold text-white"
              >
                تأكيد الحذف
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
