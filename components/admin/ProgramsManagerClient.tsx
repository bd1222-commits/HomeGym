"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  BarChart3,
  CalendarRange,
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  Wrench,
  X,
} from "lucide-react";
import type { AdminUserProgramProgressRow } from "@/app/admin/(protected)/programs/page";
import { ProgramDayExercisesModal } from "@/components/admin/ProgramDayExercisesModal";
import { LEVEL_LABELS, TRACK_SHORT_LABELS } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import { getDurationForLevel } from "@/lib/training/constants";
import { formatSupabaseError } from "@/lib/training/storage";
import type {
  Exercise,
  FitnessLevel,
  Program,
  ProgramDay,
  ProgramDayExercise,
  ProgramDayType,
  Track,
  TrainingDuration,
  Workout,
} from "@/types/database";

interface ProgramsManagerClientProps {
  initialPrograms: Program[];
  initialDays: ProgramDay[];
  initialDayExercises?: ProgramDayExercise[];
  exercises?: Exercise[];
  workouts: Workout[];
  enrollmentCounts: Record<string, number>;
  userProgressRows?: AdminUserProgramProgressRow[];
}

const DAY_TYPE_BADGE: Record<ProgramDayType, { label: string; cls: string }> = {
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

function defaultPhaseForDay(dayNum: number): {
  phaseName: string;
  dayType: ProgramDayType;
  titleAr: string;
  goalAr: string;
} {
  if (dayNum === 7 || dayNum === 14 || dayNum === 21 || dayNum === 28) {
    return {
      phaseName:
        dayNum === 7
          ? "التأسيس"
          : dayNum === 14
            ? "زيادة تدريجية"
            : dayNum === 21
              ? "تطوير وتحدي"
              : "تثبيت",
      dayType: "rest",
      titleAr: `اليوم ${dayNum} — راحة واستشفاء`,
      goalAr: "راحة العضلات وشرب الماء والنوم الجيد.",
    };
  }
  if (dayNum === 29) {
    return {
      phaseName: "تعافي ونشاط خفيف",
      dayType: "recovery",
      titleAr: "اليوم 29 — تعافٍ ونشاط خفيف",
      goalAr: "تهيئة الجسم ليوم التقييم النهائي عبر حركة لطيفة وإطالة.",
    };
  }
  if (dayNum === 30) {
    return {
      phaseName: "تقييم التقدم",
      dayType: "assessment",
      titleAr: "اليوم 30 — تقييم التقدم النهائي",
      goalAr: "قياس تطور اللياقة والقوة والتحمل بعد إتمام الخطة.",
    };
  }
  if (dayNum <= 7) {
    return {
      phaseName: "التأسيس",
      dayType: "training",
      titleAr: `اليوم ${dayNum} — التأسيس`,
      goalAr: "بناء الإيقاع الصحيح وتعلم الأداء الآمن للحركات.",
    };
  }
  if (dayNum <= 14) {
    return {
      phaseName: "زيادة تدريجية",
      dayType: "training",
      titleAr: `اليوم ${dayNum} — زيادة تدريجية`,
      goalAr: "رفع التحمل والتنسيق العضلي تدريجياً.",
    };
  }
  if (dayNum <= 21) {
    return {
      phaseName: "تطوير وتحدي",
      dayType: "training",
      titleAr: `اليوم ${dayNum} — تطوير وتحدي`,
      goalAr: "تعزيز الكثافة التدريبية وبناء الثبات.",
    };
  }
  return {
    phaseName: "تثبيت",
    dayType: "training",
    titleAr: `اليوم ${dayNum} — تثبيت المستوى`,
    goalAr: "ترسيخ النتائج ورفع الكفاءة قبل التقييم النهائي.",
  };
}

export function ProgramsManagerClient({
  initialPrograms,
  initialDays,
  initialDayExercises = [],
  exercises = [],
  workouts,
  enrollmentCounts,
  userProgressRows = [],
}: ProgramsManagerClientProps) {
  const [programs, setPrograms] = useState<Program[]>(initialPrograms);
  const [days, setDays] = useState<ProgramDay[]>(initialDays);
  const [dayExercises, setDayExercises] = useState<ProgramDayExercise[]>(
    initialDayExercises
  );
  const [counts, setCounts] =
    useState<Record<string, number>>(enrollmentCounts);

  const [mainView, setMainView] = useState<"builder" | "progress">("builder");
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(
    initialPrograms[0]?.id ?? null
  );

  const [search, setSearch] = useState("");
  const [trackFilter, setTrackFilter] = useState<"all" | Track>("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "published" | "draft"
  >("all");
  const [progressProgramFilter, setProgressProgramFilter] =
    useState<string>("all");

  // Program Modal
  const [programModalOpen, setProgramModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [pTitle, setPTitle] = useState("");
  const [pSlug, setPSlug] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pTrack, setPTrack] = useState<Track>("fat_loss");
  const [pLevel, setPLevel] = useState<FitnessLevel>("beginner");
  const [pSessionMinutes, setPSessionMinutes] = useState<TrainingDuration>(20);
  const [pDuration, setPDuration] = useState(30);
  const [pThumbnail, setPThumbnail] = useState("");
  const [pIsFree, setPIsFree] = useState(false);
  const [pIsPublished, setPIsPublished] = useState(true);
  const [pAutoPopulate30Days, setPAutoPopulate30Days] = useState(true);
  const [uploadingThumb, setUploadingThumb] = useState(false);

  // Day Add/Edit Modal + Day Exercises Builder Modal
  const [dayModalOpen, setDayModalOpen] = useState(false);
  const [editingDay, setEditingDay] = useState<ProgramDay | null>(null);
  const [dNumber, setDNumber] = useState(1);
  const [dPhaseName, setDPhaseName] = useState("التأسيس");
  const [dDayType, setDDayType] = useState<ProgramDayType>("training");
  const [dEstimatedMinutes, setDEstimatedMinutes] = useState(20);
  const [dWorkoutId, setDWorkoutId] = useState("");
  const [dTitleOverride, setDTitleOverride] = useState("");
  const [dNotes, setDNotes] = useState("");

  const [editingDayExercisesFor, setEditingDayExercisesFor] =
    useState<ProgramDay | null>(null);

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

  const filteredPrograms = useMemo(() => {
    return programs.filter((p) => {
      if (trackFilter !== "all" && p.track !== trackFilter) return false;
      if (statusFilter === "published" && !p.is_published) return false;
      if (statusFilter === "draft" && p.is_published) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !(p.title_ar || p.title).toLowerCase().includes(q) &&
          !(p.goal_ar || p.description || "").toLowerCase().includes(q)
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

  const selectedProgramPhases = useMemo(() => {
    const groups: Array<{ phaseName: string; items: ProgramDay[] }> = [];
    for (const dayRow of selectedProgramDays) {
      const phaseName = dayRow.phase_name?.trim() || "أيام البرنامج";
      const existing = groups.find((g) => g.phaseName === phaseName);
      if (existing) existing.items.push(dayRow);
      else groups.push({ phaseName, items: [dayRow] });
    }
    return groups;
  }, [selectedProgramDays]);

  const programStatsSummary = useMemo(() => {
    return programs.map((p) => {
      const rows = userProgressRows.filter((r) => r.programId === p.id);
      const totalUsers = rows.length;
      const totalCompletedDays = rows.reduce(
        (sum, r) => sum + r.completedDays.length,
        0
      );
      const avgCompletionPct =
        totalUsers > 0
          ? Math.round(
              rows.reduce(
                (sum, r) =>
                  sum +
                  Math.min(
                    100,
                    (r.completedDays.length /
                      Math.max(1, r.programDurationDays)) *
                      100
                  ),
                0
              ) / totalUsers
            )
          : 0;
      return {
        program: p,
        totalUsers,
        totalCompletedDays,
        avgCompletionPct,
      };
    });
  }, [programs, userProgressRows]);

  const filteredProgressRows = useMemo(() => {
    if (progressProgramFilter === "all") return userProgressRows;
    return userProgressRows.filter((r) => r.programId === progressProgramFilter);
  }, [userProgressRows, progressProgramFilter]);

  const openCreateProgram = () => {
    setEditingProgram(null);
    setPTitle("");
    setPSlug("");
    setPDesc("");
    setPTrack("fat_loss");
    setPLevel("beginner");
    setPSessionMinutes(20);
    setPDuration(30);
    setPThumbnail("");
    setPIsFree(false);
    setPIsPublished(true);
    setPAutoPopulate30Days(true);
    setErrorMsg(null);
    setProgramModalOpen(true);
  };

  const openEditProgram = (prog: Program) => {
    setEditingProgram(prog);
    setPTitle(prog.title_ar || prog.title);
    setPSlug(prog.slug ?? "");
    setPDesc(prog.goal_ar || prog.description || "");
    setPTrack(prog.track);
    setPLevel(prog.level);
    setPSessionMinutes(
      prog.session_minutes ?? getDurationForLevel(prog.level)
    );
    setPDuration(prog.duration_days);
    setPThumbnail(prog.thumbnail_url ?? "");
    setPIsFree(prog.is_free);
    setPIsPublished(prog.is_published);
    setPAutoPopulate30Days(false);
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
    const dur = Math.min(30, Math.max(1, Number(pDuration) || 30));
    const cleanTitle = pTitle.trim();
    const cleanSlug =
      pSlug.trim() ||
      `${pTrack === "fat_loss" ? "fat-loss" : "muscle-gain"}-${pLevel}-${Date.now()}`;
    setSaving(true);
    try {
      const supabase = createClient();
      const payload = {
        slug: cleanSlug,
        goal: pTrack === "fat_loss" ? "fat_loss" : "muscle_gain",
        title: cleanTitle,
        title_ar: cleanTitle,
        goal_ar: pDesc.trim() || null,
        description: pDesc.trim() || null,
        track: pTrack,
        level: pLevel,
        session_minutes: pSessionMinutes,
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
          p_old_values: {
            title: editingProgram.title,
            is_published: editingProgram.is_published,
          },
          p_new_values: payload,
        });
        setFeedback("تم تحديث البرنامج في Supabase بنجاح.");
      } else {
        const { data, error } = await supabase
          .from("programs")
          .insert(payload)
          .select("*")
          .single();
        if (error) throw error;

        const created = data as Program;

        if (pAutoPopulate30Days) {
          const generatedDays = Array.from({ length: dur }, (_, idx) => {
            const num = idx + 1;
            const meta = defaultPhaseForDay(num);
            return {
              program_id: created.id,
              day_number: num,
              phase_name: meta.phaseName,
              day_type: meta.dayType,
              is_rest_day: meta.dayType === "rest",
              title_ar: meta.titleAr,
              title_override: meta.titleAr,
              goal_ar: meta.goalAr,
              notes: meta.goalAr,
              estimated_minutes:
                meta.dayType === "rest"
                  ? 0
                  : meta.dayType === "recovery"
                    ? Math.round(pSessionMinutes * 0.6)
                    : pSessionMinutes,
            };
          });
          const { data: insertedDays } = await supabase
            .from("program_days")
            .insert(generatedDays)
            .select("*");
          if (insertedDays) {
            setDays((prev) => [...prev, ...(insertedDays as ProgramDay[])]);
          }
        }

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
      setErrorMsg(formatSupabaseError(err, "تعذر حفظ البرنامج."));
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
        nextState
          ? "تم نشر البرنامج للمستخدمين."
          : "تم إرجاع البرنامج إلى المسودة."
      );
    }
  };

  const handleDuplicateProgram = async (prog: Program) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const copyTitle = `${prog.title_ar || prog.title} (نسخة)`;
      const { data: copyProg, error } = await supabase
        .from("programs")
        .insert({
          slug: `${prog.slug || "program"}-copy-${Date.now()}`,
          goal: prog.goal ?? (prog.track === "fat_loss" ? "fat_loss" : "muscle_gain"),
          title: copyTitle,
          title_ar: copyTitle,
          goal_ar: prog.goal_ar,
          description: prog.description,
          track: prog.track,
          level: prog.level,
          session_minutes:
            prog.session_minutes ?? getDurationForLevel(prog.level),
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
              phase_name: d.phase_name || "التأسيس",
              day_type: d.day_type ?? (d.is_rest_day ? "rest" : "training"),
              workout_id: d.is_rest_day ? null : d.workout_id,
              is_rest_day: d.is_rest_day,
              title_ar: d.title_ar || d.title_override || `اليوم ${d.day_number}`,
              title_override: d.title_override,
              goal_ar: d.goal_ar || d.notes || "",
              notes: d.notes,
              estimated_minutes: d.estimated_minutes ?? 20,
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
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر نسخ البرنامج."));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProgram = async (prog: Program) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("programs")
        .delete()
        .eq("id", prog.id);
      if (error) throw error;

      setPrograms((prev) => prev.filter((p) => p.id !== prog.id));
      const removedDayIds = new Set(
        days.filter((d) => d.program_id === prog.id).map((d) => d.id)
      );
      setDays((prev) => prev.filter((d) => d.program_id !== prog.id));
      setDayExercises((prev) =>
        prev.filter((de) => !removedDayIds.has(de.program_day_id))
      );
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
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر حذف البرنامج."));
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
    const nextNum = Math.min(30, maxDay + 1);
    const defaults = defaultPhaseForDay(nextNum);
    setEditingDay(null);
    setDNumber(nextNum);
    setDPhaseName(defaults.phaseName);
    setDDayType(defaults.dayType);
    setDEstimatedMinutes(
      selectedProgram.session_minutes ??
        getDurationForLevel(selectedProgram.level)
    );
    setDWorkoutId(
      workouts.find((w) => w.track === selectedProgram.track)?.id ??
        workouts[0]?.id ??
        ""
    );
    setDTitleOverride(defaults.titleAr);
    setDNotes(defaults.goalAr);
    setErrorMsg(null);
    setDayModalOpen(true);
  };

  const handleSaveDay = async () => {
    if (!selectedProgram) return;
    setErrorMsg(null);
    const num = Math.min(30, Math.max(1, Number(dNumber) || 1));
    const isRest = dDayType === "rest";

    setSaving(true);
    try {
      const supabase = createClient();
      const titleClean = dTitleOverride.trim() || `اليوم ${num}`;
      const goalClean = dNotes.trim();
      const mins = isRest
        ? 0
        : Math.max(
            1,
            Number(dEstimatedMinutes) ||
              selectedProgram.session_minutes ||
              20
          );

      const payload = {
        program_id: selectedProgram.id,
        day_number: num,
        phase_name: dPhaseName.trim() || "التأسيس",
        day_type: dDayType,
        workout_id: isRest ? null : dWorkoutId || null,
        is_rest_day: isRest,
        title_ar: titleClean,
        title_override: titleClean,
        goal_ar: goalClean,
        notes: goalClean || null,
        estimated_minutes: mins,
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
      setErrorMsg(formatSupabaseError(err, "تعذر حفظ يوم البرنامج."));
    } finally {
      setSaving(false);
    }
  };

  const handleSwapDays = async (dayA: ProgramDay, dayB: ProgramDay) => {
    setErrorMsg(null);
    try {
      const supabase = createClient();
      // Program_days enforces CHECK (day_number BETWEEN 1 AND 30) or UNIQUE(program_id, day_number)
      // Delete-free temp swap won't violate CHECK if constraint allows only 1..30: check via direct or delete/reinsert?
      // Wait: if CHECK constraint is 1..30, temp value 9999 would violate it. Use DELETE/skip? No, update dayA -> swap safely via temp 31 fails if CHECK <= 30. Let's handle cleanly by swapping content fields (phase_name, day_type, title_ar, goal_ar, estimated_minutes, is_rest_day, workout_id) if day_number CHECK is strict, OR let's swap metadata cleanly + keep program_day_exercises intact? Even better: swapping program_day_exercises program_day_id too!
      const patchA = {
        phase_name: dayB.phase_name,
        day_type: dayB.day_type,
        is_rest_day: dayB.is_rest_day,
        title_ar: dayB.title_ar,
        title_override: dayB.title_override,
        goal_ar: dayB.goal_ar,
        notes: dayB.notes,
        estimated_minutes: dayB.estimated_minutes,
        workout_id: dayB.workout_id,
      };
      const patchB = {
        phase_name: dayA.phase_name,
        day_type: dayA.day_type,
        is_rest_day: dayA.is_rest_day,
        title_ar: dayA.title_ar,
        title_override: dayA.title_override,
        goal_ar: dayA.goal_ar,
        notes: dayA.notes,
        estimated_minutes: dayA.estimated_minutes,
        workout_id: dayA.workout_id,
      };

      const [{ error: err1 }, { error: err2 }] = await Promise.all([
        supabase.from("program_days").update(patchA).eq("id", dayA.id),
        supabase.from("program_days").update(patchB).eq("id", dayB.id),
      ]);
      if (err1) throw err1;
      if (err2) throw err2;

      setDays((prev) =>
        prev.map((d) => {
          if (d.id === dayA.id) return { ...d, ...patchA };
          if (d.id === dayB.id) return { ...d, ...patchB };
          return d;
        })
      );
      setFeedback(`تم تبديل محتوى اليوم ${dayA.day_number} واليوم ${dayB.day_number}.`);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر تبديل ترتيب اليومين."));
    }
  };

  const handleDeleteDay = async (dayId: string) => {
    setErrorMsg(null);
    const supabase = createClient();
    const { error } = await supabase.from("program_days").delete().eq("id", dayId);
    if (error) {
      setErrorMsg(formatSupabaseError(error, "تعذر حذف اليوم."));
      return;
    }
    setDays((prev) => prev.filter((d) => d.id !== dayId));
    setDayExercises((prev) =>
      prev.filter((row) => row.program_day_id !== dayId)
    );
    setFeedback("تمت إزالة اليوم من البرنامج.");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            إدارة البرامج الـ 30 يوماً ومتابعة التقدم
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            إنشاء وتعديل البرامج الـ 6، إدارة المراحل والأيام الثلاثين، تنسيق تمارين الإحماء والأساسي والتهدئة، ومتابعة تقدم المستخدمين.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-white/10 bg-[#1A1F29] p-1 text-xs">
            <button
              type="button"
              onClick={() => setMainView("builder")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold ${
                mainView === "builder"
                  ? "bg-[#C8FF00] text-[#0E1117]"
                  : "text-[#9CA3AF] hover:text-white"
              }`}
            >
              <CalendarRange className="h-3.5 w-3.5" />
              البرامج والأيام الـ 30
            </button>
            <button
              type="button"
              onClick={() => setMainView("progress")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold ${
                mainView === "progress"
                  ? "bg-[#C8FF00] text-[#0E1117]"
                  : "text-[#9CA3AF] hover:text-white"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              متابعة التقدم ({userProgressRows.length})
            </button>
          </div>

          {mainView === "builder" && (
            <button
              type="button"
              onClick={openCreateProgram}
              className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
            >
              <Plus className="h-4 w-4" />
              إنشاء برنامج جديد
            </button>
          )}
        </div>
      </div>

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

      {mainView === "progress" ? (
        <div className="space-y-6">
          {/* Per-Program KPI Cards */}
          <section className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {programStatsSummary.map(
              ({ program, totalUsers, totalCompletedDays, avgCompletionPct }) => (
                <div
                  key={program.id}
                  className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="rounded-full bg-[#0E1117] px-2.5 py-0.5 font-bold text-[#C8FF00]">
                      {TRACK_SHORT_LABELS[program.track]} •{" "}
                      {LEVEL_LABELS[program.level]}
                    </span>
                    <span className="font-numeric text-[#9CA3AF]">
                      {program.session_minutes ??
                        getDurationForLevel(program.level)}{" "}
                      دقيقة
                    </span>
                  </div>
                  <h3 className="font-heading text-sm font-bold text-white">
                    {program.title_ar || program.title}
                  </h3>
                  <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#0E1117] p-2.5 text-center">
                    <div>
                      <p className="text-[10px] text-[#9CA3AF]">المشتركون</p>
                      <p className="font-numeric mt-0.5 text-sm font-extrabold text-white">
                        {totalUsers}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#9CA3AF]">نسبة الإكمال</p>
                      <p className="font-numeric mt-0.5 text-sm font-extrabold text-[#C8FF00]">
                        {avgCompletionPct}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#9CA3AF]">أيام منجزة</p>
                      <p className="font-numeric mt-0.5 text-sm font-extrabold text-white">
                        {totalCompletedDays}
                      </p>
                    </div>
                  </div>
                </div>
              )
            )}
          </section>

          {/* Enrolled Users Progress + Achievements */}
          <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#C8FF00]" />
                <h2 className="font-heading text-base font-bold text-white">
                  تقدم المستخدمين وسجل الإنجازات
                </h2>
              </div>

              <select
                value={progressProgramFilter}
                onChange={(e) => setProgressProgramFilter(e.target.value)}
                className="min-h-[38px] rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              >
                <option value="all">جميع البرامج ({userProgressRows.length})</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title_ar || p.title}
                  </option>
                ))}
              </select>
            </div>

            {filteredProgressRows.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-[#0E1117] p-8 text-center text-xs text-[#9CA3AF]">
                لا توجد اشتراكات نشطة في هذا البرنامج حتى الآن.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredProgressRows.map((row) => {
                  const completedCount = row.completedDays.length;
                  const incompleteCount = Math.max(
                    0,
                    row.programDurationDays - completedCount
                  );
                  const pct = Math.min(
                    100,
                    Math.round(
                      (completedCount / Math.max(1, row.programDurationDays)) *
                        100
                    )
                  );

                  return (
                    <div
                      key={row.enrollmentId}
                      className="space-y-3 rounded-2xl border border-white/10 bg-[#0E1117] p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/admin/users/${row.userId}`}
                            className="font-heading text-sm font-bold text-white hover:text-[#C8FF00]"
                          >
                            {row.displayName}
                          </Link>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              row.isPro
                                ? "bg-[#C8FF00]/15 text-[#C8FF00]"
                                : "bg-white/10 text-[#9CA3AF]"
                            }`}
                          >
                            {row.isPro && <Crown className="h-3 w-3" />}
                            {row.isPro ? "PRO" : "مجاني"}
                          </span>
                          <span className="rounded-full bg-[#161B22] px-2.5 py-0.5 text-[10px] text-[#9CA3AF]">
                            {row.programTitle}
                          </span>
                        </div>

                        <span className="font-numeric text-[11px] font-bold text-[#C8FF00]">
                          اليوم الحالي {row.currentDay} / {row.programDurationDays} • {pct}%
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#161B22]">
                        <div
                          className="h-full rounded-full bg-[#C8FF00]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
                        <span className="font-numeric">
                          أيام مكتملة:{" "}
                          <strong className="text-emerald-300">
                            {completedCount}
                          </strong>{" "}
                          • متبقية:{" "}
                          <strong className="text-white">
                            {incompleteCount}
                          </strong>
                        </span>
                        <span className="font-numeric">
                          آخر نشاط:{" "}
                          {new Date(row.lastActivityAt).toLocaleDateString(
                            "ar-SA"
                          )}
                        </span>
                      </div>

                      {row.achievements.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#C8FF00]">
                            <Award className="h-3.5 w-3.5" />
                            الإنجازات المحفوظة:
                          </span>
                          {row.achievements.slice(0, 5).map((ach, i) => (
                            <span
                              key={`${ach.title}-${i}`}
                              className="rounded-lg border border-[#C8FF00]/25 bg-[#C8FF00]/10 px-2 py-0.5 text-[10px] text-white"
                            >
                              {ach.title} (+{ach.xpReward} XP)
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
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
                <option value="fat_loss">التخسيس وحرق الدهون</option>
                <option value="muscle">الجسم بالكامل وبناء العضلات</option>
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
                  const mins =
                    prog.session_minutes ?? getDurationForLevel(prog.level);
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
                              <span className="font-numeric inline-flex items-center gap-1 rounded-full border border-[#C8FF00]/25 px-2 py-0.5 text-[10px] text-[#C8FF00]">
                                <Clock className="h-3 w-3" />
                                {mins} د
                              </span>
                            </div>
                            <h3 className="font-heading mt-2 text-base font-bold text-white">
                              {prog.title_ar || prog.title}
                            </h3>
                          </div>
                          <span className="font-numeric shrink-0 rounded-xl bg-[#0E1117] px-2.5 py-1 text-xs font-bold text-[#C8FF00]">
                            {prog.duration_days} يوم
                          </span>
                        </div>
                        {(prog.goal_ar || prog.description) && (
                          <p className="mt-1.5 line-clamp-2 text-xs text-[#9CA3AF]">
                            {prog.goal_ar || prog.description}
                          </p>
                        )}
                        <p className="font-numeric mt-2 text-[11px] text-[#9CA3AF]">
                          المشتركون في البرنامج:{" "}
                          <strong className="text-white">{enrolled}</strong>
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
                              <EyeOff className="h-3 w-3" /> إيقاف النشر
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

            {/* 30-Day Builder Grouped by Phases */}
            <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 lg:col-span-7">
              {!selectedProgram ? (
                <div className="flex h-64 flex-col items-center justify-center text-center text-xs text-[#9CA3AF]">
                  <CalendarRange className="mb-2 h-8 w-8 opacity-50" />
                  اختر برنامجاً من القائمة لعرض وإدارة مراحله وأيامه الثلاثين.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div>
                      <h2 className="font-heading text-lg font-bold text-white">
                        {selectedProgram.title_ar || selectedProgram.title}
                      </h2>
                      <p className="text-[11px] text-[#9CA3AF]">
                        المدة المقررة:{" "}
                        <span className="font-numeric text-white">
                          {selectedProgram.duration_days}
                        </span>{" "}
                        يوماً • المضافة حالياً:{" "}
                        <span className="font-numeric text-[#C8FF00]">
                          {selectedProgramDays.length}
                        </span>{" "}
                        •{" "}
                        <span className="font-numeric text-white">
                          {selectedProgram.session_minutes ??
                            getDurationForLevel(selectedProgram.level)}{" "}
                          دقيقة للجلسة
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

                  {selectedProgramPhases.length === 0 ? (
                    <p className="py-10 text-center text-xs text-[#9CA3AF]">
                      لم تتم إضافة أيام لهذا البرنامج بعد.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {selectedProgramPhases.map((phase) => (
                        <div
                          key={phase.phaseName}
                          className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3.5"
                        >
                          <div className="flex items-center justify-between border-b border-white/10 pb-2 text-xs">
                            <span className="font-bold text-[#C8FF00]">
                              مرحلة: {phase.phaseName}
                            </span>
                            <span className="font-numeric text-[#9CA3AF]">
                              {phase.items.length} أيام
                            </span>
                          </div>

                          <div className="space-y-2">
                            {phase.items.map((day) => {
                              const idxInAll = selectedProgramDays.findIndex(
                                (d) => d.id === day.id
                              );
                              const dType: ProgramDayType =
                                day.day_type ??
                                (day.is_rest_day ? "rest" : "training");
                              const badge =
                                DAY_TYPE_BADGE[dType] ?? DAY_TYPE_BADGE.training;
                              const secCounts = exercisesCountByDay.get(
                                day.id
                              ) ?? {
                                warmup: 0,
                                main: 0,
                                cooldown: 0,
                              };

                              return (
                                <div
                                  key={day.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#161B22] px-3 py-2.5"
                                >
                                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                    <span className="font-numeric flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0E1117] text-xs font-bold text-[#C8FF00]">
                                      {day.day_number}
                                    </span>
                                    <div className="min-w-0 space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <p className="truncate text-xs font-bold text-white">
                                          {day.title_ar ||
                                            day.title_override ||
                                            `اليوم ${day.day_number}`}
                                        </p>
                                        <span
                                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                                        >
                                          {badge.label}
                                        </span>
                                      </div>
                                      <p className="font-numeric text-[11px] text-[#9CA3AF]">
                                        {dType === "rest" ? (
                                          <span className="inline-flex items-center gap-1 text-sky-300">
                                            <Coffee className="h-3 w-3" /> يوم
                                            راحة واستشفاء
                                          </span>
                                        ) : (
                                          <>
                                            {day.estimated_minutes ||
                                              selectedProgram.session_minutes}{" "}
                                            د • إحماء ({secCounts.warmup}) •
                                            أساسي ({secCounts.main}) • تهدئة (
                                            {secCounts.cooldown})
                                          </>
                                        )}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={idxInAll <= 0}
                                      onClick={() =>
                                        idxInAll > 0 &&
                                        void handleSwapDays(
                                          day,
                                          selectedProgramDays[idxInAll - 1]
                                        )
                                      }
                                      title="تبديل للأعلى"
                                      className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-white disabled:opacity-30"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        idxInAll < 0 ||
                                        idxInAll >=
                                          selectedProgramDays.length - 1
                                      }
                                      onClick={() =>
                                        idxInAll >= 0 &&
                                        idxInAll <
                                          selectedProgramDays.length - 1 &&
                                        void handleSwapDays(
                                          day,
                                          selectedProgramDays[idxInAll + 1]
                                        )
                                      }
                                      title="تبديل للأسفل"
                                      className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-white disabled:opacity-30"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingDayExercisesFor(day)
                                      }
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#C8FF00]"
                                    >
                                      <Wrench className="h-3 w-3" />
                                      إدارة اليوم والتمارين
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteDay(day.id)}
                                      className="cursor-pointer rounded-lg border border-red-500/30 bg-red-500/10 p-1.5 text-red-300"
                                      title="حذف اليوم"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Day & 3-Section Exercises Modal */}
      {editingDayExercisesFor && selectedProgram && (
        <ProgramDayExercisesModal
          programTitle={selectedProgram.title_ar || selectedProgram.title}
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

      {/* Program Create/Edit Modal */}
      {programModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4">
          <div className="my-6 w-full max-w-lg space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                {editingProgram ? "تعديل البرنامج" : "إنشاء برنامج جديد (30 يوماً)"}
              </h3>
              <button
                type="button"
                onClick={() => setProgramModalOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  اسم البرنامج بالعربي
                </label>
                <input
                  type="text"
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  المعرّف (Slug)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={pSlug}
                  onChange={(e) => setPSlug(e.target.value)}
                  placeholder="fat-loss-beginner"
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                وصف / هدف البرنامج
              </label>
              <textarea
                rows={2}
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-3 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  الهدف / المسار
                </label>
                <select
                  value={pTrack}
                  onChange={(e) => setPTrack(e.target.value as Track)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                >
                  <option value="fat_loss">التخسيس وحرق الدهون</option>
                  <option value="muscle">الجسم بالكامل وبناء العضلات</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  المستوى
                </label>
                <select
                  value={pLevel}
                  onChange={(e) => {
                    const nextLevel = e.target.value as FitnessLevel;
                    setPLevel(nextLevel);
                    setPSessionMinutes(getDurationForLevel(nextLevel));
                  }}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                >
                  <option value="beginner">مبتدئ</option>
                  <option value="intermediate">متوسط</option>
                  <option value="advanced">متقدم</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  مدة الجلسة
                </label>
                <select
                  value={pSessionMinutes}
                  onChange={(e) =>
                    setPSessionMinutes(Number(e.target.value) as TrainingDuration)
                  }
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                >
                  <option value={20}>20 دقيقة</option>
                  <option value={40}>40 دقيقة</option>
                  <option value={60}>60 دقيقة</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  عدد الأيام
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={pDuration}
                  onChange={(e) => setPDuration(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                صورة الغلاف (رابط أو رفع)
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

            <div className="flex flex-wrap gap-4 pt-1 text-xs text-white">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={pIsPublished}
                  onChange={(e) => setPIsPublished(e.target.checked)}
                  className="h-4 w-4 accent-[#C8FF00]"
                />
                منشور للمستخدمين
              </label>
              {!editingProgram && (
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={pAutoPopulate30Days}
                    onChange={(e) => setPAutoPopulate30Days(e.target.checked)}
                    className="h-4 w-4 accent-[#C8FF00]"
                  />
                  إنشاء الـ 30 يوماً بمراحلها تلقائياً
                </label>
              )}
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
                {editingProgram ? "حفظ التعديلات" : "إنشاء وحفظ البرنامج"}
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

      {/* Add Day Modal */}
      {dayModalOpen && selectedProgram && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-5 text-xs">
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
                <label className="mb-1 block text-[#9CA3AF]">رقم اليوم (1–30)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={dNumber}
                  onChange={(e) => setDNumber(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">نوع اليوم</label>
                <select
                  value={dDayType}
                  onChange={(e) =>
                    setDDayType(e.target.value as ProgramDayType)
                  }
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  <option value="training">تدريب أساسي</option>
                  <option value="recovery">تعافٍ ونشاط خفيف</option>
                  <option value="rest">يوم راحة</option>
                  <option value="assessment">تقييم التقدم</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[#9CA3AF]">اسم المرحلة</label>
                <input
                  type="text"
                  value={dPhaseName}
                  onChange={(e) => setDPhaseName(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  المدة المقدرة (دقائق)
                </label>
                <input
                  type="number"
                  min={0}
                  value={dDayType === "rest" ? 0 : dEstimatedMinutes}
                  disabled={dDayType === "rest"}
                  onChange={(e) => setDEstimatedMinutes(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white disabled:opacity-50"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[#9CA3AF]">عنوان اليوم</label>
              <input
                type="text"
                value={dTitleOverride}
                onChange={(e) => setDTitleOverride(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-[#9CA3AF]">هدف / ملاحظات اليوم</label>
              <input
                type="text"
                value={dNotes}
                onChange={(e) => setDNotes(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveDay}
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] font-bold text-[#0E1117]"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                حفظ اليوم
              </button>
              <button
                type="button"
                onClick={() => setDayModalOpen(false)}
                className="min-h-[42px] cursor-pointer rounded-xl border border-white/15 px-4 text-[#9CA3AF]"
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
          <div className="w-full max-w-lg space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-5">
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
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-4">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-[#C8FF00]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#C8FF00]">
                  {TRACK_SHORT_LABELS[previewProgram.track]} •{" "}
                  {previewProgram.session_minutes ??
                    getDurationForLevel(previewProgram.level)}{" "}
                  دقيقة
                </span>
                <span className="font-numeric text-xs text-[#9CA3AF]">
                  {previewProgram.duration_days} يوماً
                </span>
              </div>
              <h4 className="font-heading text-lg font-bold text-white">
                {previewProgram.title_ar || previewProgram.title}
              </h4>
              <p className="text-xs text-[#9CA3AF]">
                {previewProgram.goal_ar || previewProgram.description || "بدون وصف."}
              </p>
              <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto border-t border-white/10 pt-2">
                {days
                  .filter((d) => d.program_id === previewProgram.id)
                  .sort((a, b) => a.day_number - b.day_number)
                  .map((d) => {
                    const sec = exercisesCountByDay.get(d.id) ?? {
                      warmup: 0,
                      main: 0,
                      cooldown: 0,
                    };
                    return (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#1A1F29] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-numeric ml-2 font-bold text-[#C8FF00]">
                            ي{d.day_number}
                          </span>
                          <span className="text-white">
                            {d.title_ar ||
                              d.title_override ||
                              (d.workout_id
                                ? workoutMap.get(d.workout_id)?.title
                                : "جلسة")}
                          </span>
                          <p className="font-numeric text-[10px] text-[#9CA3AF]">
                            {d.day_type === "rest"
                              ? "راحة"
                              : `${d.phase_name} • ${sec.warmup} إحماء / ${sec.main} أساسي / ${sec.cooldown} تهدئة`}
                          </p>
                        </div>
                        {(d.workout_id || d.id) && (
                          <Link
                            href={`/workout/${d.workout_id ?? d.id}`}
                            target="_blank"
                            className="shrink-0 text-[#C8FF00] hover:underline"
                            title="فتح صفحة اليوم للمعاينة"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-red-500/30 bg-[#1A1F29] p-5">
            <div className="flex items-center gap-2 text-red-300">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-heading text-base font-bold text-white">
                تأكيد حذف البرنامج
              </h3>
            </div>
            <p className="text-xs text-[#9CA3AF]">
              سيتم حذف البرنامج{" "}
              <strong className="text-white">
                {deleteTarget.title_ar || deleteTarget.title}
              </strong>{" "}
              مع جميع أيامه المرتبطة (المسجلون فيه حالياً:{" "}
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
