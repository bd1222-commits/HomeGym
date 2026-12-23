"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Copy,
  Dumbbell,
  Edit3,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  LEVEL_LABELS,
  SAFETY_TAG_LABELS,
  TRACK_SHORT_LABELS,
} from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import {
  EXERCISE_VIDEO_BUCKET,
  formatSupabaseError,
} from "@/lib/training/storage";
import type {
  Exercise,
  ExerciseAlternative,
  FitnessLevel,
  Program,
  SafetyTag,
  Track,
  Workout,
} from "@/types/database";

export interface ProgramExerciseLink {
  id: string;
  program_id: string;
  exercise_id: string;
  order_index: number;
}

interface WorkoutsExercisesManagerClientProps {
  initialWorkouts: Workout[];
  initialExercises: Exercise[];
  programs: Program[];
  initialLinks: ProgramExerciseLink[];
}

const SAFETY_OPTIONS: SafetyTag[] = [
  "no_jumping",
  "knee_friendly",
  "back_friendly",
];

const MUSCLE_SUGGESTIONS = [
  "الصدر والذراعين",
  "الظهر والأكتاف",
  "الأرجل والأرداف",
  "البطن والجذع",
  "الجسم بالكامل",
  "كارديو ولياقة",
];

function getPreviewKind(url: string): "video" | "image" | "none" {
  const trimmed = url.trim();
  if (!trimmed) return "none";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "none";
    }
    const lower = parsed.pathname.toLowerCase();
    if (lower.endsWith(".mp4") || lower.endsWith(".webm")) return "video";
    return "image";
  } catch {
    return "none";
  }
}

export function WorkoutsExercisesManagerClient({
  initialWorkouts,
  initialExercises,
  programs,
  initialLinks,
}: WorkoutsExercisesManagerClientProps) {
  const [workouts, setWorkouts] = useState<Workout[]>(initialWorkouts);
  const [exercises, setExercises] = useState<Exercise[]>(initialExercises);
  const [links, setLinks] = useState<ProgramExerciseLink[]>(initialLinks);

  const [viewMode, setViewMode] = useState<"workouts" | "library">("workouts");
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string | null>(
    initialWorkouts[0]?.id ?? null
  );

  // Filters
  const [search, setSearch] = useState("");
  const [trackFilter, setTrackFilter] = useState<"all" | Track>("all");
  const [levelFilter, setLevelFilter] = useState<"all" | FitnessLevel>("all");
  const [muscleFilter, setMuscleFilter] = useState("all");
  const [equipmentFilter, setEquipmentFilter] = useState("all");

  // Workout Modal
  const [workoutModalOpen, setWorkoutModalOpen] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState<Workout | null>(null);
  const [wTitle, setWTitle] = useState("");
  const [wTrack, setWTrack] = useState<Track>("muscle");
  const [wLevel, setWLevel] = useState<FitnessLevel>("beginner");
  const [wDayNumber, setWDayNumber] = useState(1);
  const [wDuration, setWDuration] = useState(20);
  const [wIsFree, setWIsFree] = useState(false);
  const [wSafetyTags, setWSafetyTags] = useState<SafetyTag[]>([]);
  const [wThumbnail, setWThumbnail] = useState("");

  // Exercise Modal
  const [exerciseModalOpen, setExerciseModalOpen] = useState(false);
  const [editingExercise, setEditingExercise] = useState<Exercise | null>(null);
  const [eWorkoutId, setEWorkoutId] = useState("");
  const [eName, setEName] = useState("");
  const [eMediaUrl, setEMediaUrl] = useState("");
  const [eWorkSec, setEWorkSec] = useState(40);
  const [eRestSec, setERestSec] = useState(30);
  const [eOrderIndex, setEOrderIndex] = useState(1);
  const [eTargetMuscle, setETargetMuscle] = useState("الجسم بالكامل");
  const [eDifficulty, setEDifficulty] = useState<FitnessLevel>("beginner");
  const [eEquipment, setEEquipment] = useState("بدون معدات");
  const [eInstructions, setEInstructions] = useState("");
  const [eCommonMistakes, setECommonMistakes] = useState("");
  const [eWarnings, setEWarnings] = useState("");
  const [eSafetyTags, setESafetyTags] = useState<SafetyTag[]>([]);
  const [eAlternatives, setEAlternatives] = useState<ExerciseAlternative[]>([]);
  const [eIsPublished, setEIsPublished] = useState(true);
  const [eProgramIds, setEProgramIds] = useState<string[]>([]);
  const [ePreviewFailed, setEPreviewFailed] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [confirmDeleteWorkout, setConfirmDeleteWorkout] =
    useState<Workout | null>(null);
  const [confirmDeleteExercise, setConfirmDeleteExercise] =
    useState<Exercise | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const workoutMap = useMemo(() => {
    const map = new Map<string, Workout>();
    for (const w of workouts) map.set(w.id, w);
    return map;
  }, [workouts]);

  const distinctMuscles = useMemo(() => {
    const set = new Set<string>(MUSCLE_SUGGESTIONS);
    for (const ex of exercises) {
      if (ex.target_muscle?.trim()) set.add(ex.target_muscle.trim());
    }
    return Array.from(set);
  }, [exercises]);

  const distinctEquipment = useMemo(() => {
    const set = new Set<string>(["بدون معدات", "حائط / كرسي ثابت"]);
    for (const ex of exercises) {
      if (ex.equipment?.trim()) set.add(ex.equipment.trim());
    }
    return Array.from(set);
  }, [exercises]);

  const filteredWorkouts = useMemo(() => {
    return workouts.filter((w) => {
      if (trackFilter !== "all" && w.track !== trackFilter) return false;
      if (levelFilter !== "all" && w.level !== levelFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!w.title.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [levelFilter, search, trackFilter, workouts]);

  const selectedWorkout = useMemo(
    () => workouts.find((w) => w.id === selectedWorkoutId) ?? null,
    [selectedWorkoutId, workouts]
  );

  const selectedWorkoutExercises = useMemo(() => {
    if (!selectedWorkoutId) return [];
    return exercises
      .filter((e) => e.workout_id === selectedWorkoutId)
      .sort((a, b) => a.order_index - b.order_index);
  }, [exercises, selectedWorkoutId]);

  const filteredLibraryExercises = useMemo(() => {
    return exercises.filter((ex) => {
      const parent = ex.workout_id ? workoutMap.get(ex.workout_id) : undefined;
      if (trackFilter !== "all" && parent?.track !== trackFilter) return false;
      if (
        levelFilter !== "all" &&
        (ex.difficulty ?? parent?.level) !== levelFilter
      ) {
        return false;
      }
      if (muscleFilter !== "all" && ex.target_muscle !== muscleFilter) {
        return false;
      }
      if (equipmentFilter !== "all" && ex.equipment !== equipmentFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !ex.name_ar.toLowerCase().includes(q) &&
          !(ex.instructions || "").toLowerCase().includes(q) &&
          !(ex.target_muscle || "").toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    equipmentFilter,
    exercises,
    levelFilter,
    muscleFilter,
    search,
    trackFilter,
    workoutMap,
  ]);

  const openCreateWorkout = () => {
    setEditingWorkout(null);
    setWTitle("");
    setWTrack("muscle");
    setWLevel("beginner");
    setWDayNumber(1);
    setWDuration(20);
    setWIsFree(false);
    setWSafetyTags([]);
    setWThumbnail("");
    setErrorMsg(null);
    setWorkoutModalOpen(true);
  };

  const openEditWorkout = (w: Workout) => {
    setEditingWorkout(w);
    setWTitle(w.title);
    setWTrack(w.track);
    setWLevel(w.level);
    setWDayNumber(w.day_number);
    setWDuration(w.duration_minutes);
    setWIsFree(w.is_free);
    setWSafetyTags(w.safety_tags ?? []);
    setWThumbnail(w.thumbnail_url ?? "");
    setErrorMsg(null);
    setWorkoutModalOpen(true);
  };

  const handleSaveWorkout = async () => {
    setErrorMsg(null);
    if (!wTitle.trim()) {
      setErrorMsg("أدخل عنوان الجلسة التدريبية.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const payload = {
        title: wTitle.trim(),
        track: wTrack,
        level: wLevel,
        day_number: Math.max(1, Number(wDayNumber) || 1),
        duration_minutes: Math.max(1, Number(wDuration) || 20),
        is_free: wIsFree,
        safety_tags: wSafetyTags,
        thumbnail_url: wThumbnail.trim() || null,
      };

      if (editingWorkout) {
        const { data, error } = await supabase
          .from("workouts")
          .update(payload)
          .eq("id", editingWorkout.id)
          .select("*")
          .single();
        if (error) throw error;
        const updated = data as Workout;
        setWorkouts((prev) =>
          prev.map((w) => (w.id === updated.id ? updated : w))
        );
        await supabase.rpc("admin_write_audit_log", {
          p_action: "update_workout",
          p_entity_type: "workout",
          p_entity_id: updated.id,
          p_old_values: { title: editingWorkout.title },
          p_new_values: payload,
        });
        setFeedback("تم تحديث الجلسة.");
      } else {
        const { data, error } = await supabase
          .from("workouts")
          .insert(payload)
          .select("*")
          .single();
        if (error) throw error;
        const created = data as Workout;
        setWorkouts((prev) => [created, ...prev]);
        setSelectedWorkoutId(created.id);
        await supabase.rpc("admin_write_audit_log", {
          p_action: "create_workout",
          p_entity_type: "workout",
          p_entity_id: created.id,
          p_old_values: null,
          p_new_values: payload,
        });
        setFeedback("تمت إضافة الجلسة بنجاح.");
      }

      setWorkoutModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر حفظ الجلسة.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWorkout = async (w: Workout) => {
    const supabase = createClient();
    const { error } = await supabase.from("workouts").delete().eq("id", w.id);
    if (!error) {
      setWorkouts((prev) => prev.filter((item) => item.id !== w.id));
      setExercises((prev) => prev.filter((e) => e.workout_id !== w.id));
      if (selectedWorkoutId === w.id) setSelectedWorkoutId(null);
      await supabase.rpc("admin_write_audit_log", {
        p_action: "delete_workout",
        p_entity_type: "workout",
        p_entity_id: w.id,
        p_old_values: { title: w.title },
        p_new_values: null,
      });
      setConfirmDeleteWorkout(null);
      setFeedback("تم حذف الجلسة وتمارينها.");
    }
  };

  const openCreateExercise = (workoutId?: string) => {
    const targetWid = workoutId || selectedWorkoutId || workouts[0]?.id || "";
    const nextOrder =
      exercises
        .filter((e) => e.workout_id === targetWid)
        .reduce((max, e) => Math.max(max, e.order_index), 0) + 1;
    setEditingExercise(null);
    setEWorkoutId(targetWid);
    setEName("");
    setEMediaUrl("");
    setEWorkSec(40);
    setERestSec(20);
    setEOrderIndex(nextOrder);
    setETargetMuscle("الجسم بالكامل");
    setEDifficulty("beginner");
    setEEquipment("بدون معدات");
    setEInstructions("");
    setECommonMistakes("");
    setEWarnings("");
    setESafetyTags([]);
    setEAlternatives([]);
    setEIsPublished(true);
    setEProgramIds([]);
    setEPreviewFailed(false);
    setErrorMsg(null);
    setExerciseModalOpen(true);
  };

  const openEditExercise = (ex: Exercise) => {
    setEditingExercise(ex);
    setEWorkoutId(ex.workout_id ?? "");
    setEName(ex.name_ar);
    setEMediaUrl(ex.video_url ?? ex.media_url ?? "");
    setEWorkSec(ex.work_seconds);
    setERestSec(ex.rest_seconds);
    setEOrderIndex(ex.order_index);
    setETargetMuscle(ex.target_muscle ?? "الجسم بالكامل");
    setEDifficulty(ex.difficulty ?? "beginner");
    setEEquipment(ex.equipment ?? "بدون معدات");
    setEInstructions(ex.instructions ?? "");
    setECommonMistakes(ex.common_mistakes ?? "");
    setEWarnings(ex.warnings ?? "");
    setESafetyTags(ex.safety_tags ?? []);
    setEAlternatives(ex.alternatives ?? []);
    setEIsPublished(ex.is_published ?? true);
    setEProgramIds(
      links.filter((l) => l.exercise_id === ex.id).map((l) => l.program_id)
    );
    setEPreviewFailed(false);
    setErrorMsg(null);
    setExerciseModalOpen(true);
  };

  const handleUploadExerciseMedia = async (file: File) => {
    setUploadingMedia(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const lower = file.name.toLowerCase();
      const ext = lower.split(".").pop() || "mp4";
      const filePath = `${editingExercise?.slug || editingExercise?.id || "exercise"}-${Date.now()}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from(EXERCISE_VIDEO_BUCKET)
        .upload(filePath, file, {
          contentType: file.type || "video/mp4",
          upsert: true,
        });
      if (uploadErr) throw uploadErr;

      const {
        data: { publicUrl },
      } = supabase.storage.from(EXERCISE_VIDEO_BUCKET).getPublicUrl(filePath);
      if (publicUrl) {
        setEMediaUrl(publicUrl);
        setEPreviewFailed(false);
      }
    } catch (err) {
      setErrorMsg(
        formatSupabaseError(
          err,
          "تعذر رفع ملف الفيديو إلى Supabase Storage (exercise-videos)."
        )
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSaveExercise = async () => {
    setErrorMsg(null);
    if (!eName.trim()) {
      setErrorMsg("أدخل اسم التمرين بالعربية.");
      return;
    }
    if (!eWorkoutId) {
      setErrorMsg("اختر الجلسة التي ينتمي إليها التمرين.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const cleanedAlternatives = eAlternatives
        .filter((a) => a.name_ar.trim())
        .map((a) => ({
          name_ar: a.name_ar.trim(),
          notes: a.notes?.trim() || undefined,
        }));

      const nextVideoUrl = eMediaUrl.trim() || null;
      const payload = {
        workout_id: eWorkoutId,
        name_ar: eName.trim(),
        video_url: nextVideoUrl,
        media_url: nextVideoUrl,
        video_status: nextVideoUrl ? "approved" : "none",
        work_seconds: Math.max(5, Number(eWorkSec) || 40),
        rest_seconds: Math.max(0, Number(eRestSec) || 30),
        order_index: Math.max(1, Number(eOrderIndex) || 1),
        target_muscle: eTargetMuscle.trim() || "الجسم بالكامل",
        target_muscles: [eTargetMuscle.trim() || "الجسم بالكامل"],
        level: eDifficulty,
        difficulty: eDifficulty,
        equipment: eEquipment.trim() || "بدون معدات",
        instructions_ar: eInstructions.trim() || null,
        instructions: eInstructions.trim() || null,
        common_mistakes_ar: eCommonMistakes.trim() || null,
        common_mistakes: eCommonMistakes.trim() || null,
        warnings: eWarnings.trim() || null,
        safety_tags: eSafetyTags,
        alternatives: cleanedAlternatives,
        is_active: eIsPublished,
        status: eIsPublished ? "published" : "inactive",
        is_published: eIsPublished,
        updated_at: new Date().toISOString(),
      };

      let savedExercise: Exercise;
      if (editingExercise) {
        const { data, error } = await supabase
          .from("exercises")
          .update(payload)
          .eq("id", editingExercise.id)
          .select("*")
          .single();
        if (error) throw error;
        savedExercise = data as Exercise;
        setExercises((prev) =>
          prev.map((e) => (e.id === savedExercise.id ? savedExercise : e))
        );
        await supabase.rpc("admin_write_audit_log", {
          p_action: "update_exercise",
          p_entity_type: "exercise",
          p_entity_id: savedExercise.id,
          p_old_values: { name_ar: editingExercise.name_ar },
          p_new_values: payload,
        });
      } else {
        const { data, error } = await supabase
          .from("exercises")
          .insert(payload)
          .select("*")
          .single();
        if (error) throw error;
        savedExercise = data as Exercise;
        setExercises((prev) => [...prev, savedExercise]);
        await supabase.rpc("admin_write_audit_log", {
          p_action: "create_exercise",
          p_entity_type: "exercise",
          p_entity_id: savedExercise.id,
          p_old_values: null,
          p_new_values: payload,
        });
      }

      // Sync program_exercises multi-program links
      await supabase
        .from("program_exercises")
        .delete()
        .eq("exercise_id", savedExercise.id);

      let updatedLinks = links.filter(
        (l) => l.exercise_id !== savedExercise.id
      );
      if (eProgramIds.length > 0) {
        const { data: newLinks } = await supabase
          .from("program_exercises")
          .insert(
            eProgramIds.map((pid, idx) => ({
              program_id: pid,
              exercise_id: savedExercise.id,
              order_index: idx + 1,
            }))
          )
          .select("*");
        updatedLinks = [
          ...updatedLinks,
          ...((newLinks ?? []) as ProgramExerciseLink[]),
        ];
      }
      setLinks(updatedLinks);

      setExerciseModalOpen(false);
      setFeedback("تم حفظ التمرين وتحديث ارتباطات البرامج.");
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر حفظ التمرين."));
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicateExercise = async (ex: Exercise) => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("exercises")
      .insert({
        workout_id: ex.workout_id,
        name_ar: `${ex.name_ar} (نسخة)`,
        media_url: ex.media_url,
        work_seconds: ex.work_seconds,
        rest_seconds: ex.rest_seconds,
        order_index: ex.order_index + 1,
        target_muscle: ex.target_muscle,
        difficulty: ex.difficulty,
        equipment: ex.equipment,
        instructions: ex.instructions,
        common_mistakes: ex.common_mistakes,
        warnings: ex.warnings,
        safety_tags: ex.safety_tags,
        alternatives: ex.alternatives ?? [],
        is_published: false,
      })
      .select("*")
      .single();

    if (!error && data) {
      const created = data as Exercise;
      setExercises((prev) => [...prev, created]);
      await supabase.rpc("admin_write_audit_log", {
        p_action: "duplicate_exercise",
        p_entity_type: "exercise",
        p_entity_id: created.id,
        p_old_values: { source_exercise_id: ex.id },
        p_new_values: { name_ar: created.name_ar },
      });
      setFeedback("تم نسخ التمرين كمسودة غير منشورة.");
    }
  };

  const handleToggleExercisePublish = async (ex: Exercise) => {
    const supabase = createClient();
    const next = !(ex.is_published ?? true);
    const { error } = await supabase
      .from("exercises")
      .update({ is_published: next, updated_at: new Date().toISOString() })
      .eq("id", ex.id);
    if (!error) {
      setExercises((prev) =>
        prev.map((item) =>
          item.id === ex.id ? { ...item, is_published: next } : item
        )
      );
    }
  };

  const handleSwapExerciseOrder = async (exA: Exercise, exB: Exercise) => {
    const supabase = createClient();
    await supabase
      .from("exercises")
      .update({ order_index: exB.order_index })
      .eq("id", exA.id);
    await supabase
      .from("exercises")
      .update({ order_index: exA.order_index })
      .eq("id", exB.id);

    setExercises((prev) =>
      prev.map((e) => {
        if (e.id === exA.id) return { ...e, order_index: exB.order_index };
        if (e.id === exB.id) return { ...e, order_index: exA.order_index };
        return e;
      })
    );
  };

  const handleDeleteExercise = async (ex: Exercise) => {
    const supabase = createClient();
    const { error } = await supabase.from("exercises").delete().eq("id", ex.id);
    if (!error) {
      setExercises((prev) => prev.filter((item) => item.id !== ex.id));
      await supabase.rpc("admin_write_audit_log", {
        p_action: "delete_exercise",
        p_entity_type: "exercise",
        p_entity_id: ex.id,
        p_old_values: { name_ar: ex.name_ar },
        p_new_values: null,
      });
      setConfirmDeleteExercise(null);
      setFeedback("تم حذف التمرين.");
    }
  };

  const previewKind = getPreviewKind(eMediaUrl);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            إدارة الجلسات والتمارين
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            رفع وسائط Cloudflare R2، تصنيف العضلات والصعوبة، تنبيهات السلامة والبدائل الحركية، وربط البرامج.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openCreateExercise()}
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 text-xs font-bold text-[#C8FF00]"
          >
            <Plus className="h-4 w-4" />
            إضافة تمرين
          </button>
          <button
            type="button"
            onClick={openCreateWorkout}
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
          >
            <Plus className="h-4 w-4" />
            إضافة جلسة جديدة
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          {feedback}
        </div>
      )}

      {/* Mode Switch + Filters */}
      <section className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setViewMode("workouts")}
            className={`min-h-[38px] cursor-pointer rounded-xl px-4 text-xs font-bold transition ${
              viewMode === "workouts"
                ? "bg-[#C8FF00] text-[#0E1117]"
                : "border border-white/15 bg-[#0E1117] text-[#9CA3AF]"
            }`}
          >
            الجلسات التدريبية ({filteredWorkouts.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("library")}
            className={`min-h-[38px] cursor-pointer rounded-xl px-4 text-xs font-bold transition ${
              viewMode === "library"
                ? "bg-[#C8FF00] text-[#0E1117]"
                : "border border-white/15 bg-[#0E1117] text-[#9CA3AF]"
            }`}
          >
            كل التمارين والبحث الشامل ({filteredLibraryExercises.length})
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في الجلسات والتمارين..."
              className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white"
            />
          </div>
          <div className="md:col-span-2">
            <select
              value={trackFilter}
              onChange={(e) => setTrackFilter(e.target.value as "all" | Track)}
              className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
            >
              <option value="all">كل المسارات</option>
              <option value="muscle">بناء العضلات</option>
              <option value="fat_loss">التخسيس</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={levelFilter}
              onChange={(e) =>
                setLevelFilter(e.target.value as "all" | FitnessLevel)
              }
              className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
            >
              <option value="all">كل المستويات</option>
              <option value="beginner">مبتدئ</option>
              <option value="intermediate">متوسط</option>
              <option value="advanced">متقدم</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={muscleFilter}
              onChange={(e) => setMuscleFilter(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
            >
              <option value="all">كل العضلات</option>
              {distinctMuscles.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={equipmentFilter}
              onChange={(e) => setEquipmentFilter(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
            >
              <option value="all">كل المعدات</option>
              {distinctEquipment.map((eq) => (
                <option key={eq} value={eq}>
                  {eq}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {viewMode === "workouts" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Workouts Column */}
          <div className="space-y-3 lg:col-span-5">
            {filteredWorkouts.map((w) => {
              const exCount = exercises.filter(
                (e) => e.workout_id === w.id
              ).length;
              return (
                <div
                  key={w.id}
                  className={`rounded-3xl border p-4 transition ${
                    selectedWorkoutId === w.id
                      ? "border-[#C8FF00] bg-[#1A1F29]"
                      : "border-white/10 bg-[#1A1F29] hover:border-white/25"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedWorkoutId(w.id)}
                    className="w-full cursor-pointer text-right"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-white">
                        {TRACK_SHORT_LABELS[w.track]} • اليوم {w.day_number}
                      </span>
                      <span
                        className={
                          w.is_free ? "font-bold text-[#C8FF00]" : "text-[#9CA3AF]"
                        }
                      >
                        {w.is_free ? "مجانية" : "PRO"}
                      </span>
                    </div>
                    <h3 className="font-heading mt-2 text-base font-bold text-white">
                      {w.title}
                    </h3>
                    <p className="font-numeric mt-1 text-xs text-[#9CA3AF]">
                      {w.duration_minutes} دقيقة • {LEVEL_LABELS[w.level]} •{" "}
                      {exCount} تمرين
                    </p>
                  </button>
                  <div className="mt-3 flex gap-2 border-t border-white/10 pt-3">
                    <button
                      type="button"
                      onClick={() => openEditWorkout(w)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-2.5 py-1.5 text-[11px] text-white"
                    >
                      <Edit3 className="h-3 w-3" /> تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteWorkout(w)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300"
                    >
                      <Trash2 className="h-3 w-3" /> حذف
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Workout Exercises */}
          <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 lg:col-span-7">
            {!selectedWorkout ? (
              <div className="flex h-64 flex-col items-center justify-center text-xs text-[#9CA3AF]">
                <Dumbbell className="mb-2 h-8 w-8 opacity-40" />
                اختر جلسة لعرض وإدارة تمارينها.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <h2 className="font-heading text-lg font-bold text-white">
                      تمارين: {selectedWorkout.title}
                    </h2>
                    <p className="text-[11px] text-[#9CA3AF]">
                      رتب التمارين وحدد تعليمات الأداء والسلامة وبدائل الحركة.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateExercise(selectedWorkout.id)}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl bg-[#C8FF00] px-3 text-xs font-bold text-[#0E1117]"
                  >
                    <Plus className="h-4 w-4" />
                    إضافة تمرين للجلسة
                  </button>
                </div>

                {selectedWorkoutExercises.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[#9CA3AF]">
                    لا توجد تمارين في هذه الجلسة بعد.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedWorkoutExercises.map((ex, idx) => (
                      <div
                        key={ex.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E1117] p-3.5"
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-numeric flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1A1F29] text-xs font-bold text-[#C8FF00]">
                            {ex.order_index}
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-bold text-white">
                                {ex.name_ar}
                              </p>
                              {ex.is_published === false && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                  مخفي
                                </span>
                              )}
                            </div>
                            <p className="font-numeric mt-0.5 text-[11px] text-[#9CA3AF]">
                              {ex.work_seconds}ث عمل / {ex.rest_seconds}ث راحة •{" "}
                              {ex.target_muscle || "عام"} •{" "}
                              {ex.equipment || "بدون معدات"}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              void handleSwapExerciseOrder(
                                ex,
                                selectedWorkoutExercises[idx - 1]
                              )
                            }
                            className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-white disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === selectedWorkoutExercises.length - 1}
                            onClick={() =>
                              void handleSwapExerciseOrder(
                                ex,
                                selectedWorkoutExercises[idx + 1]
                              )
                            }
                            className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-white disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleExercisePublish(ex)}
                            title={
                              ex.is_published === false
                                ? "نشر التمرين"
                                : "إخفاء التمرين"
                            }
                            className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-white"
                          >
                            {ex.is_published === false ? (
                              <EyeOff className="h-3.5 w-3.5 text-amber-300" />
                            ) : (
                              <Eye className="h-3.5 w-3.5 text-[#C8FF00]" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDuplicateExercise(ex)}
                            title="نسخ التمرين"
                            className="cursor-pointer rounded-lg border border-white/15 p-1.5 text-white"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditExercise(ex)}
                            className="cursor-pointer rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-white"
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteExercise(ex)}
                            className="cursor-pointer rounded-lg border border-red-500/30 bg-red-500/10 p-1.5 text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Library Mode */
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredLibraryExercises.map((ex) => {
            const parent = ex.workout_id ? workoutMap.get(ex.workout_id) : undefined;
            const linkedProgs = links.filter(
              (l) => l.exercise_id === ex.id
            ).length;
            return (
              <div
                key={ex.id}
                className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#1A1F29] p-4"
              >
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="rounded-full bg-[#0E1117] px-2.5 py-0.5 text-[#C8FF00]">
                      {ex.target_muscle || "عام"}
                    </span>
                    <span
                      className={
                        ex.is_published === false
                          ? "text-amber-300"
                          : "text-[#9CA3AF]"
                      }
                    >
                      {ex.is_published === false ? "غير منشور" : "منشور"}
                    </span>
                  </div>
                  <h3 className="font-heading mt-2 text-base font-bold text-white">
                    {ex.name_ar}
                  </h3>
                  <p className="mt-1 text-xs text-[#9CA3AF]">
                    الجلسة: {parent?.title || "—"} • المعدات:{" "}
                    {ex.equipment || "بدون معدات"} • مرتبط بـ{" "}
                    <span className="font-numeric text-white">
                      {linkedProgs}
                    </span>{" "}
                    برامج
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => openEditExercise(ex)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-3 py-1.5 text-[11px] text-white"
                  >
                    <Edit3 className="h-3 w-3" /> تعديل التفاصيل
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleExercisePublish(ex)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-3 py-1.5 text-[11px] text-white"
                  >
                    {ex.is_published === false ? "نشر" : "إخفاء"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDuplicateExercise(ex)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-3 py-1.5 text-[11px] text-white"
                  >
                    <Copy className="h-3 w-3" /> نسخ
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Workout Modal */}
      {workoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                {editingWorkout ? "تعديل الجلسة" : "إضافة جلسة جديدة"}
              </h3>
              <button
                type="button"
                onClick={() => setWorkoutModalOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                عنوان الجلسة
              </label>
              <input
                type="text"
                value={wTitle}
                onChange={(e) => setWTitle(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  المسار
                </label>
                <select
                  value={wTrack}
                  onChange={(e) => setWTrack(e.target.value as Track)}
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
                  value={wLevel}
                  onChange={(e) => setWLevel(e.target.value as FitnessLevel)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                >
                  <option value="beginner">مبتدئ</option>
                  <option value="intermediate">متوسط</option>
                  <option value="advanced">متقدم</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  رقم اليوم
                </label>
                <input
                  type="number"
                  min={1}
                  value={wDayNumber}
                  onChange={(e) => setWDayNumber(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  المدة (دقائق)
                </label>
                <input
                  type="number"
                  min={1}
                  value={wDuration}
                  onChange={(e) => setWDuration(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                وسوم الأمان
              </label>
              <div className="flex flex-wrap gap-2">
                {SAFETY_OPTIONS.map((tag) => {
                  const active = wSafetyTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setWSafetyTags((prev) =>
                          active
                            ? prev.filter((t) => t !== tag)
                            : [...prev, tag]
                        )
                      }
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] ${
                        active
                          ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                          : "border-white/15 bg-[#0E1117] text-[#9CA3AF]"
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      {SAFETY_TAG_LABELS[tag]}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-white">
              <input
                type="checkbox"
                checked={wIsFree}
                onChange={(e) => setWIsFree(e.target.checked)}
                className="h-4 w-4 accent-[#C8FF00]"
              />
              جلسة مجانية متاحة لباقة Free
            </label>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveWorkout}
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                حفظ الجلسة
              </button>
              <button
                type="button"
                onClick={() => setWorkoutModalOpen(false)}
                className="min-h-[42px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exercise Modal */}
      {exerciseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4">
          <div className="my-6 w-full max-w-2xl rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                {editingExercise ? "تعديل التمرين" : "إضافة تمرين جديد"}
              </h3>
              <button
                type="button"
                onClick={() => setExerciseModalOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  اسم التمرين بالعربية
                </label>
                <input
                  type="text"
                  value={eName}
                  onChange={(e) => setEName(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  الجلسة التدريبية
                </label>
                <select
                  value={eWorkoutId}
                  onChange={(e) => setEWorkoutId(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                >
                  {workouts.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* R2 Media Input + Upload + Preview */}
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Film className="h-4 w-4 text-[#C8FF00]" />
                وسائط التمرين (رابط Cloudflare R2 العام أو رفع مباشر)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="url"
                  dir="ltr"
                  value={eMediaUrl}
                  onChange={(e) => {
                    setEMediaUrl(e.target.value);
                    setEPreviewFailed(false);
                  }}
                  placeholder="https://cdn.example.com/exercise.mp4"
                  className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
                />
                <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white hover:border-[#C8FF00]">
                  {uploadingMedia ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4 text-[#C8FF00]" />
                  )}
                  رفع إلى R2
                  <input
                    type="file"
                    accept="video/mp4,video/webm,image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadExerciseMedia(f);
                    }}
                  />
                </label>
              </div>

              {previewKind !== "none" && !ePreviewFailed && (
                <div className="mt-2 overflow-hidden rounded-xl border border-white/10 bg-black/50">
                  {previewKind === "video" ? (
                    <video
                      src={eMediaUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      controls
                      onError={() => setEPreviewFailed(true)}
                      className="max-h-44 w-full object-contain"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={eMediaUrl}
                      alt={eName || "معاينة التمرين"}
                      onError={() => setEPreviewFailed(true)}
                      className="max-h-44 w-full object-contain"
                    />
                  )}
                </div>
              )}
              {ePreviewFailed && (
                <p className="flex items-center gap-1 text-[11px] text-amber-300">
                  <ImageIcon className="h-3.5 w-3.5" /> تعذر تحميل المعاينة من
                  الرابط المدخل.
                </p>
              )}
            </div>

            {/* Timing + Order */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 flex items-center gap-1 text-xs text-[#9CA3AF]">
                  <Clock className="h-3.5 w-3.5" /> العمل (ثانية)
                </label>
                <input
                  type="number"
                  min={5}
                  value={eWorkSec}
                  onChange={(e) => setEWorkSec(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  الراحة (ثانية)
                </label>
                <input
                  type="number"
                  min={0}
                  value={eRestSec}
                  onChange={(e) => setERestSec(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  الترتيب
                </label>
                <input
                  type="number"
                  min={1}
                  value={eOrderIndex}
                  onChange={(e) => setEOrderIndex(Number(e.target.value))}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                />
              </div>
            </div>

            {/* Classification */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  العضلة المستهدفة
                </label>
                <input
                  list="muscle-suggestions"
                  value={eTargetMuscle}
                  onChange={(e) => setETargetMuscle(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                />
                <datalist id="muscle-suggestions">
                  {MUSCLE_SUGGESTIONS.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  مستوى الصعوبة
                </label>
                <select
                  value={eDifficulty}
                  onChange={(e) =>
                    setEDifficulty(e.target.value as FitnessLevel)
                  }
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                >
                  <option value="beginner">مبتدئ</option>
                  <option value="intermediate">متوسط</option>
                  <option value="advanced">متقدم</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  المعدات المطلوبة
                </label>
                <input
                  type="text"
                  value={eEquipment}
                  onChange={(e) => setEEquipment(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                />
              </div>
            </div>

            {/* Instructions, Common Mistakes, Warnings */}
            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                تعليمات الأداء الصحيح
              </label>
              <textarea
                rows={2}
                value={eInstructions}
                onChange={(e) => setEInstructions(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  الأخطاء الشائعة
                </label>
                <textarea
                  rows={2}
                  value={eCommonMistakes}
                  onChange={(e) => setECommonMistakes(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  التحذيرات وتنبيهات السلامة
                </label>
                <textarea
                  rows={2}
                  value={eWarnings}
                  onChange={(e) => setEWarnings(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-xs text-white"
                />
              </div>
            </div>

            {/* Safety Tags */}
            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                وسوم السلامة
              </label>
              <div className="flex flex-wrap gap-2">
                {SAFETY_OPTIONS.map((tag) => {
                  const active = eSafetyTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setESafetyTags((prev) =>
                          active
                            ? prev.filter((t) => t !== tag)
                            : [...prev, tag]
                        )
                      }
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] ${
                        active
                          ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                          : "border-white/15 bg-[#0E1117] text-[#9CA3AF]"
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      {SAFETY_TAG_LABELS[tag]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Alternatives with explicit non-medical warning */}
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  البدائل التدريبية الحركية
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEAlternatives((prev) => [
                      ...prev,
                      { name_ar: "", notes: "" },
                    ])
                  }
                  className="cursor-pointer rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-[#C8FF00]"
                >
                  + إضافة بديل
                </button>
              </div>
              <p className="flex items-center gap-1 text-[11px] text-amber-300/90">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                تُعرض هذه البدائل كخيارات حركية إرشادية ويجب مراجعتها من مختص مؤهل خاصة لحالات الركبة والظهر.
              </p>
              {eAlternatives.map((alt, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={alt.name_ar}
                    onChange={(e) =>
                      setEAlternatives((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, name_ar: e.target.value } : a
                        )
                      )
                    }
                    placeholder="اسم التمرين البديل"
                    className="col-span-5 rounded-lg border border-white/15 bg-[#1A1F29] px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={alt.notes ?? ""}
                    onChange={(e) =>
                      setEAlternatives((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, notes: e.target.value } : a
                        )
                      )
                    }
                    placeholder="ملاحظة الأداء"
                    className="col-span-6 rounded-lg border border-white/15 bg-[#1A1F29] px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setEAlternatives((prev) =>
                        prev.filter((_, i) => i !== idx)
                      )
                    }
                    className="col-span-1 flex cursor-pointer items-center justify-center rounded-lg text-red-300 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Multi-program linking */}
            {programs.length > 0 && (
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs text-[#9CA3AF]">
                  <Link2 className="h-3.5 w-3.5 text-[#C8FF00]" />
                  ربط التمرين بأكثر من برنامج تدريبي
                </label>
                <div className="flex flex-wrap gap-2">
                  {programs.map((prog) => {
                    const checked = eProgramIds.includes(prog.id);
                    return (
                      <button
                        key={prog.id}
                        type="button"
                        onClick={() =>
                          setEProgramIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== prog.id)
                              : [...prev, prog.id]
                          )
                        }
                        className={`cursor-pointer rounded-xl border px-3 py-1.5 text-[11px] ${
                          checked
                            ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                            : "border-white/15 bg-[#0E1117] text-[#9CA3AF]"
                        }`}
                      >
                        {prog.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2 text-xs text-white">
              <input
                type="checkbox"
                checked={eIsPublished}
                onChange={(e) => setEIsPublished(e.target.checked)}
                className="h-4 w-4 accent-[#C8FF00]"
              />
              نشر التمرين في مكتبة التمارين للمستخدمين
            </label>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveExercise}
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingExercise ? "حفظ التعديلات" : "إضافة التمرين"}
              </button>
              <button
                type="button"
                onClick={() => setExerciseModalOpen(false)}
                className="min-h-[42px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Workout Confirm */}
      {confirmDeleteWorkout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-red-500/30 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center gap-2 text-red-300">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-heading text-base font-bold text-white">
                تأكيد حذف الجلسة
              </h3>
            </div>
            <p className="text-xs text-[#9CA3AF]">
              سيتم حذف الجلسة{" "}
              <strong className="text-white">
                {confirmDeleteWorkout.title}
              </strong>{" "}
              وجميع التمارين المرتبطة بها.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleDeleteWorkout(confirmDeleteWorkout)}
                className="min-h-[40px] flex-1 cursor-pointer rounded-xl bg-red-500 text-xs font-bold text-white"
              >
                تأكيد الحذف
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteWorkout(null)}
                className="min-h-[40px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Exercise Confirm */}
      {confirmDeleteExercise && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-red-500/30 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center gap-2 text-red-300">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-heading text-base font-bold text-white">
                تأكيد حذف التمرين
              </h3>
            </div>
            <p className="text-xs text-[#9CA3AF]">
              هل أنت متأكد من حذف التمرين{" "}
              <strong className="text-white">
                {confirmDeleteExercise.name_ar}
              </strong>
              ؟
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleDeleteExercise(confirmDeleteExercise)}
                className="min-h-[40px] flex-1 cursor-pointer rounded-xl bg-red-500 text-xs font-bold text-white"
              >
                تأكيد الحذف
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteExercise(null)}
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
