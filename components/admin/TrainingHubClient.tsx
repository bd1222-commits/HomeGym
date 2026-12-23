"use client";

import { useMemo, useState } from "react";
import {
  Archive,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Edit3,
  Eye,
  Film,
  Flame,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  MoreVertical,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { ExerciseVideoFrame } from "@/components/ExerciseVideoFrame";
import { AdminExerciseVideosSection } from "@/components/admin/AdminExerciseVideosSection";
import { AdminVideoEditorModal } from "@/components/admin/AdminVideoEditorModal";
import { AdminWorkoutCoversSection } from "@/components/admin/AdminWorkoutCoversSection";
import { TrainingPlansTab } from "@/components/admin/TrainingPlansTab";
import { TrainingRoutinesAndRestTab } from "@/components/admin/TrainingRoutinesAndRestTab";
import { LEVEL_LABELS } from "@/lib/onboarding";
import type { WorkoutCoverOverrides } from "@/lib/training/covers";
import {
  CATEGORY_LABEL_MAP,
  EXERCISE_CATEGORIES,
  EXERCISE_STATUS_LABELS,
  RESTRICTION_LABELS,
  VIDEO_STATUS_LABELS,
} from "@/lib/training/constants";
import {
  EXERCISE_VIDEO_BUCKET,
  formatSupabaseError,
  TRAINING_VIDEO_BUCKET,
} from "@/lib/training/storage";
import { createClient } from "@/lib/supabase/client";
import type {
  CooldownRoutine,
  CooldownRoutineExercise,
  Exercise,
  ExerciseAlternativeRow,
  ExerciseCategory,
  ExercisePublishStatus,
  FitnessLevel,
  Program,
  ProgramDay,
  ProgramDayExercise,
  RestrictionType,
  TrainingSettings,
  VideoStatus,
  WarmupRoutine,
  WarmupRoutineExercise,
  Workout,
  WorkoutExerciseConfig,
} from "@/types/database";

export interface TrainingStatsPayload {
  total_exercises: number;
  basic_exercises_count?: number;
  archived_exercises_count?: number;
  exercises_with_video: number;
  exercises_without_video: number;
  approved_videos: number;
  total_plans: number;
  published_program_days: number;
  warmup_exercises_count: number;
  cooldown_exercises_count: number;
  alternatives_count: number;
}

interface DeleteInspectPayload {
  exercise_id: string;
  name_ar: string;
  status: string;
  workout_exercises_count: number;
  warmup_links_count: number;
  cooldown_links_count: number;
  alternatives_count: number;
  workout_logs_count: number;
  can_hard_delete: boolean;
  has_video: boolean;
}

interface TrainingHubClientProps {
  stats: TrainingStatsPayload;
  initialExercises: Exercise[];
  initialSignedVideos: Record<string, string>;
  initialPrograms: Program[];
  initialProgramDays: ProgramDay[];
  initialProgramDayExercises?: ProgramDayExercise[];
  initialWorkouts: Workout[];
  initialWorkoutExercises: WorkoutExerciseConfig[];
  initialWarmups: WarmupRoutine[];
  initialWarmupItems: WarmupRoutineExercise[];
  initialCooldowns: CooldownRoutine[];
  initialCooldownItems: CooldownRoutineExercise[];
  initialAlternatives: ExerciseAlternativeRow[];
  initialSettings: TrainingSettings | null;
  initialWorkoutCovers: WorkoutCoverOverrides;
}

const PAGE_SIZE = 15;
const RESTRICTIONS: RestrictionType[] = [
  "knee",
  "lower_back",
  "wrist",
  "jumping",
];

export function TrainingHubClient({
  stats: initialStats,
  initialExercises,
  initialSignedVideos,
  initialPrograms,
  initialProgramDays,
  initialProgramDayExercises = [],
  initialWorkouts,
  initialWorkoutExercises,
  initialWarmups,
  initialWarmupItems,
  initialCooldowns,
  initialCooldownItems,
  initialAlternatives,
  initialSettings,
  initialWorkoutCovers,
}: TrainingHubClientProps) {
  const [activeTab, setActiveTab] = useState<
    | "covers"
    | "videos"
    | "library"
    | "plans"
    | "warmup"
    | "cooldown"
    | "alternatives"
  >("covers");

  const [exercises, setExercises] = useState<Exercise[]>(initialExercises);
  const [signedMap, setSignedMap] =
    useState<Record<string, string>>(initialSignedVideos);
  const [stats, setStats] = useState<TrainingStatsPayload>(initialStats);

  // Library Movement Group + Filters + Pagination
  const [groupFilter, setGroupFilter] = useState<
    "all" | "basic" | "warmup" | "cooldown" | "archived"
  >("all");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | ExerciseCategory
  >("all");
  const [levelFilter, setLevelFilter] = useState<
    "all" | "level_all" | FitnessLevel
  >("all");
  const [videoFilter, setVideoFilter] = useState<"all" | VideoStatus>("all");
  const [page, setPage] = useState(1);
  const [dragExerciseId, setDragExerciseId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Preview & Video & Safe Delete/Archive Modals
  const [previewTarget, setPreviewTarget] = useState<Exercise | null>(null);
  const [videoTarget, setVideoTarget] = useState<Exercise | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Exercise | null>(null);
  const [deleteInspect, setDeleteInspect] =
    useState<DeleteInspectPayload | null>(null);
  const [deleteProgramDayLinksCount, setDeleteProgramDayLinksCount] =
    useState(0);
  const [deleteInspectLoading, setDeleteInspectLoading] = useState(false);
  const [deleteExecuting, setDeleteExecuting] = useState(false);
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);

  // Full Exercise Edit/Create Modal (synced with Stage 1 DB schema)
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [fSlug, setFSlug] = useState("");
  const [fNameAr, setFNameAr] = useState("");
  const [fNameEn, setFNameEn] = useState("");
  const [fCategory, setFCategory] = useState<ExerciseCategory>("full_body");
  const [fExerciseType, setFExerciseType] = useState("strength");
  const [fPrimaryMuscle, setFPrimaryMuscle] = useState("");
  const [fSecondaryMuscles, setFSecondaryMuscles] = useState("");
  const [fDescAr, setFDescAr] = useState("");
  const [fStepsText, setFStepsText] = useState("");
  const [fMistakes, setFMistakes] = useState("");
  const [fLevel, setFLevel] = useState<"all" | FitnessLevel>("beginner");
  const [fMovementType, setFMovementType] = useState("compound");
  const [fImpact, setFImpact] = useState<"low" | "moderate" | "high">("low");
  const [fRequiresJump, setFRequiresJump] = useState(false);
  const [fNeedsItem, setFNeedsItem] = useState(false);
  const [fItemNote, setFItemNote] = useState("");
  const [fRestricted, setFRestricted] = useState<RestrictionType[]>([]);
  const [fSafeAltSlug, setFSafeAltSlug] = useState("");
  const [fRegressionId, setFRegressionId] = useState("");
  const [fProgressionId, setFProgressionId] = useState("");
  const [fSets, setFSets] = useState(3);
  const [fRepsOrSecLabel, setFRepsOrSecLabel] = useState("40 ثانية");
  const [fReps, setFReps] = useState("12");
  const [fDurationSec, setFDurationSec] = useState("40");
  const [fRestSec, setFRestSec] = useState(30);
  const [fOrderIndex, setFOrderIndex] = useState(1);
  const [fIsActive, setFIsActive] = useState(true);
  const [fStatus, setFStatus] = useState<ExercisePublishStatus>("published");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeNonArchivedExercises = useMemo(
    () => exercises.filter((e) => e.status !== "archived"),
    [exercises]
  );

  const groupCounts = useMemo(() => {
    let basic = 0;
    let warmup = 0;
    let cooldown = 0;
    let archived = 0;
    for (const e of exercises) {
      if (e.status === "archived") {
        archived += 1;
      } else if (e.category === "warmup") {
        warmup += 1;
      } else if (e.category === "cooldown") {
        cooldown += 1;
      } else {
        basic += 1;
      }
    }
    return { basic, warmup, cooldown, archived };
  }, [exercises]);

  const filteredExercises = useMemo(() => {
    return exercises
      .filter((e) => {
        if (groupFilter === "archived") {
          if (e.status !== "archived") return false;
        } else {
          if (e.status === "archived") return false;
          if (groupFilter === "warmup" && e.category !== "warmup") return false;
          if (groupFilter === "cooldown" && e.category !== "cooldown") {
            return false;
          }
          if (
            groupFilter === "basic" &&
            (e.category === "warmup" || e.category === "cooldown")
          ) {
            return false;
          }
        }

        if (categoryFilter !== "all" && e.category !== categoryFilter) {
          return false;
        }
        if (levelFilter !== "all") {
          const exLvl = e.level ?? e.difficulty ?? "beginner";
          if (levelFilter === "level_all") {
            if (exLvl !== "all") return false;
          } else if (exLvl !== levelFilter) {
            return false;
          }
        }
        if (videoFilter !== "all" && (e.video_status ?? "none") !== videoFilter) {
          return false;
        }
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          const muscleStr = Array.isArray(e.target_muscles)
            ? e.target_muscles.join(" ")
            : e.target_muscle || "";
          if (
            !e.name_ar.toLowerCase().includes(q) &&
            !(e.name_en || "").toLowerCase().includes(q) &&
            !(e.slug || "").toLowerCase().includes(q) &&
            !muscleStr.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => a.order_index - b.order_index);
  }, [categoryFilter, exercises, groupFilter, levelFilter, search, videoFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredExercises.length / PAGE_SIZE));
  const pagedExercises = filteredExercises.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  const refreshStats = async () => {
    const supabase = createClient();
    const { data } = await supabase.rpc("admin_get_training_stats");
    if (data) setStats(data as TrainingStatsPayload);
  };

  const openCreateExercise = () => {
    setEditing(null);
    setFSlug("");
    setFNameAr("");
    setFNameEn("");
    setFCategory("full_body");
    setFExerciseType("strength");
    setFPrimaryMuscle("الجسم بالكامل");
    setFSecondaryMuscles("");
    setFDescAr("");
    setFStepsText("");
    setFMistakes("");
    setFLevel("beginner");
    setFMovementType("compound");
    setFImpact("low");
    setFRequiresJump(false);
    setFNeedsItem(false);
    setFItemNote("");
    setFRestricted([]);
    setFSafeAltSlug("");
    setFRegressionId("");
    setFProgressionId("");
    setFSets(3);
    setFRepsOrSecLabel("40 ثانية");
    setFReps("12");
    setFDurationSec("40");
    setFRestSec(30);
    setFOrderIndex(exercises.length + 1);
    setFIsActive(true);
    setFStatus("published");
    setErrorMsg(null);
    setFormOpen(true);
  };

  const openEditExercise = (ex: Exercise) => {
    setEditing(ex);
    setFSlug(ex.slug ?? "");
    setFNameAr(ex.name_ar);
    setFNameEn(ex.name_en ?? "");
    setFCategory(ex.category ?? "full_body");
    setFExerciseType(ex.exercise_type ?? "strength");
    setFPrimaryMuscle(
      Array.isArray(ex.target_muscles) && ex.target_muscles.length > 0
        ? ex.target_muscles.join("، ")
        : ex.target_muscle ?? ""
    );
    setFSecondaryMuscles((ex.secondary_muscles ?? []).join("، "));
    setFDescAr(ex.instructions_ar ?? ex.description_ar ?? ex.instructions ?? "");
    setFStepsText((ex.execution_steps ?? []).join("\n"));
    setFMistakes(ex.common_mistakes_ar ?? ex.common_mistakes ?? "");
    setFLevel(ex.level ?? ex.difficulty ?? "beginner");
    setFMovementType(ex.movement_type ?? "compound");
    setFImpact(ex.impact_level ?? "low");
    setFRequiresJump(Boolean(ex.requires_jumping));
    setFNeedsItem(Boolean(ex.needs_household_item));
    setFItemNote(ex.household_item_note ?? "");
    setFRestricted(ex.restricted_joints ?? []);
    setFSafeAltSlug(ex.safe_alternative_slug ?? "");
    setFRegressionId(ex.regression_exercise_id ?? "");
    setFProgressionId(ex.progression_exercise_id ?? "");
    setFSets(ex.default_sets ?? 3);
    setFRepsOrSecLabel(
      ex.default_reps_or_seconds ??
        (ex.default_reps ? `${ex.default_reps} تكرار` : `${ex.work_seconds ?? 40} ثانية`)
    );
    setFReps(ex.default_reps ? String(ex.default_reps) : "");
    setFDurationSec(
      String(ex.default_duration_seconds ?? ex.work_seconds ?? 40)
    );
    setFRestSec(ex.rest_seconds ?? ex.default_rest_seconds ?? 30);
    setFOrderIndex(ex.order_index);
    const activeBool = ex.is_active !== false && ex.status === "published";
    setFIsActive(activeBool);
    setFStatus(ex.status ?? (activeBool ? "published" : "inactive"));
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleSaveExercise = async () => {
    setErrorMsg(null);
    if (!fNameAr.trim()) {
      setErrorMsg("أدخل الاسم العربي للتمرين.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const steps = fStepsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const primaryMusclesArr = fPrimaryMuscle
        .split(/[,،]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const secMuscles = fSecondaryMuscles
        .split(/[,،]/)
        .map((s) => s.trim())
        .filter(Boolean);

      const cleanSlug =
        fSlug.trim() ||
        (fNameEn.trim()
          ? fNameEn
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "")
          : `exercise-${Date.now()}`);

      const effectiveDifficulty: FitnessLevel =
        fLevel === "all" ? "beginner" : fLevel;
      const effectiveStatus: ExercisePublishStatus = fIsActive
        ? fStatus === "archived"
          ? "published"
          : fStatus
        : "inactive";

      const payload = {
        slug: cleanSlug,
        name_ar: fNameAr.trim(),
        name_en: fNameEn.trim() || null,
        category: fCategory,
        exercise_type: fExerciseType || "strength",
        level: fLevel,
        difficulty: effectiveDifficulty,
        target_muscles: primaryMusclesArr,
        target_muscle: primaryMusclesArr[0] || fPrimaryMuscle.trim() || null,
        secondary_muscles: secMuscles,
        instructions_ar: fDescAr.trim() || null,
        description_ar: fDescAr.trim() || null,
        execution_steps: steps,
        instructions: steps[0] || fDescAr.trim() || null,
        common_mistakes_ar: fMistakes.trim() || null,
        common_mistakes: fMistakes.trim() || null,
        movement_type: fMovementType,
        impact_level: fImpact,
        requires_jumping: fRequiresJump,
        needs_household_item: fNeedsItem,
        household_item_note: fNeedsItem ? fItemNote.trim() || null : null,
        equipment: fNeedsItem ? fItemNote.trim() || "أداة منزلية" : "بدون معدات",
        restricted_joints: fRestricted,
        safe_alternative_slug: fSafeAltSlug.trim() || null,
        regression_exercise_id: fRegressionId || null,
        progression_exercise_id: fProgressionId || null,
        default_sets: Math.max(1, Number(fSets) || 1),
        default_reps_or_seconds: fRepsOrSecLabel.trim() || "40 ثانية",
        default_reps: fReps.trim() ? Number(fReps) : null,
        default_duration_seconds: fDurationSec.trim()
          ? Number(fDurationSec)
          : null,
        work_seconds: Math.max(10, Number(fDurationSec) || 40),
        default_rest_seconds: Math.max(0, Number(fRestSec) || 0),
        rest_seconds: Math.max(0, Number(fRestSec) || 0),
        order_index: Math.max(1, Number(fOrderIndex) || 1),
        is_active: fIsActive,
        status: effectiveStatus,
        is_published: fIsActive && effectiveStatus === "published",
        updated_at: new Date().toISOString(),
      };

      if (editing) {
        const { data, error } = await supabase
          .from("exercises")
          .update(payload)
          .eq("id", editing.id)
          .select("*")
          .single();
        if (error) throw error;
        const updated = data as Exercise;
        setExercises((prev) =>
          prev.map((e) => (e.id === updated.id ? updated : e))
        );
        await supabase.rpc("admin_write_audit_log", {
          p_action: "update_library_exercise",
          p_entity_type: "exercise",
          p_entity_id: updated.id,
          p_old_values: { name_ar: editing.name_ar },
          p_new_values: {
            name_ar: updated.name_ar,
            status: updated.status,
            is_active: updated.is_active,
          },
        });
        setFeedback("تم تحديث بيانات التمرين في Supabase بنجاح.");
      } else {
        const { data, error } = await supabase
          .from("exercises")
          .insert({ ...payload, video_status: "none" })
          .select("*")
          .single();
        if (error) throw error;
        const created = data as Exercise;
        setExercises((prev) => [created, ...prev]);
        await supabase.rpc("admin_write_audit_log", {
          p_action: "create_library_exercise",
          p_entity_type: "exercise",
          p_entity_id: created.id,
          p_old_values: null,
          p_new_values: { name_ar: created.name_ar, slug: created.slug },
        });
        setFeedback("تمت إضافة التمرين إلى مكتبة Supabase بنجاح.");
      }

      setFormOpen(false);
      await refreshStats();
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر حفظ التمرين."));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleExerciseStatus = async (ex: Exercise) => {
    setOpenMenuId(null);
    const currentlyActive = ex.is_active !== false && ex.status === "published";
    const next: ExercisePublishStatus = currentlyActive ? "inactive" : "published";
    const nextActive = !currentlyActive;
    const supabase = createClient();
    const { error } = await supabase
      .from("exercises")
      .update({
        is_active: nextActive,
        status: next,
        is_published: nextActive,
        archived_at: null,
        archived_reason: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ex.id);
    if (!error) {
      setExercises((prev) =>
        prev.map((item) =>
          item.id === ex.id
            ? {
                ...item,
                is_active: nextActive,
                status: next,
                is_published: nextActive,
                archived_at: null,
                archived_reason: null,
              }
            : item
        )
      );
      setFeedback(
        nextActive
          ? `تم تفعيل ونشر «${ex.name_ar}».`
          : `تم إيقاف «${ex.name_ar}» مؤقتاً.`
      );
      await refreshStats();
    }
  };

  const openSafeDeleteModal = async (ex: Exercise) => {
    setOpenMenuId(null);
    setDeleteTarget(ex);
    setDeleteInspect(null);
    setDeleteProgramDayLinksCount(0);
    setDeleteModalError(null);
    setDeleteInspectLoading(true);
    try {
      const supabase = createClient();
      const [{ data, error }, { count: dayExCount }] = await Promise.all([
        supabase.rpc("admin_delete_or_archive_exercise", {
          p_exercise_id: ex.id,
          p_mode: "inspect",
        }),
        supabase
          .from("program_day_exercises")
          .select("id", { count: "exact", head: true })
          .eq("exercise_id", ex.id),
      ]);
      if (error) throw error;
      setDeleteProgramDayLinksCount(dayExCount ?? 0);
      setDeleteInspect(data as DeleteInspectPayload);
    } catch (err) {
      setDeleteModalError(
        formatSupabaseError(err, "تعذر فحص ارتباطات التمرين.")
      );
    } finally {
      setDeleteInspectLoading(false);
    }
  };

  const executeSafeDeleteOrArchive = async (mode: "delete" | "archive") => {
    if (!deleteTarget) return;
    setDeleteExecuting(true);
    setDeleteModalError(null);
    try {
      const supabase = createClient();

      if (mode === "delete") {
        // Safely unlink program_day_exercises references before RPC hard delete
        if (deleteProgramDayLinksCount > 0) {
          const { error: unlinkErr } = await supabase
            .from("program_day_exercises")
            .delete()
            .eq("exercise_id", deleteTarget.id);
          if (unlinkErr) throw unlinkErr;
        }
        // Clear self-referencing safe_alternative_slug on other rows
        if (deleteTarget.slug) {
          await supabase
            .from("exercises")
            .update({ safe_alternative_slug: null })
            .eq("safe_alternative_slug", deleteTarget.slug);
        }
      }

      const { data, error } = await supabase.rpc(
        "admin_delete_or_archive_exercise",
        { p_exercise_id: deleteTarget.id, p_mode: mode }
      );
      if (error) throw error;

      const res = data as {
        outcome: "deleted" | "archived";
        forced_by_links?: boolean;
        delete_storage_path?: string | null;
      };

      if (res.outcome === "deleted") {
        if (res.delete_storage_path) {
          await supabase.storage
            .from(TRAINING_VIDEO_BUCKET)
            .remove([res.delete_storage_path]);
        }
        // Also delete from public exercise-videos bucket if stored there
        const vidUrl = deleteTarget.video_url || deleteTarget.media_url || "";
        const marker = `/storage/v1/object/public/${EXERCISE_VIDEO_BUCKET}/`;
        const markerIdx = vidUrl.indexOf(marker);
        if (markerIdx !== -1) {
          const objPath = decodeURIComponent(
            vidUrl.slice(markerIdx + marker.length).split("?")[0]
          );
          if (objPath) {
            await supabase.storage
              .from(EXERCISE_VIDEO_BUCKET)
              .remove([objPath]);
          }
        }
        setExercises((prev) => prev.filter((item) => item.id !== deleteTarget.id));
        setFeedback(`تم حذف «${deleteTarget.name_ar}» نهائياً بأمان.`);
      } else {
        await supabase
          .from("exercises")
          .update({ is_active: false })
          .eq("id", deleteTarget.id);
        setExercises((prev) =>
          prev.map((item) =>
            item.id === deleteTarget.id
              ? {
                  ...item,
                  is_active: false,
                  status: "archived",
                  is_published: false,
                  archived_at: new Date().toISOString(),
                }
              : item
          )
        );
        setFeedback(
          res.forced_by_links
            ? `التمرين «${deleteTarget.name_ar}» مرتبط بخطط أو سجلات إنجاز؛ تم إيقافه وأرشفته بأمان.`
            : `تمت أرشفة «${deleteTarget.name_ar}» وإيقافه بأمان.`
        );
      }

      setDeleteTarget(null);
      setDeleteInspect(null);
      await refreshStats();
    } catch (err) {
      setDeleteModalError(formatSupabaseError(err, "تعذر تنفيذ العملية."));
    } finally {
      setDeleteExecuting(false);
    }
  };

  const handleQuickArchive = async (ex: Exercise) => {
    setOpenMenuId(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_delete_or_archive_exercise", {
      p_exercise_id: ex.id,
      p_mode: "archive",
    });
    if (!error) {
      setExercises((prev) =>
        prev.map((item) =>
          item.id === ex.id
            ? {
                ...item,
                status: "archived",
                is_published: false,
                archived_at: new Date().toISOString(),
              }
            : item
        )
      );
      setFeedback(`تمت أرشفة «${ex.name_ar}» بأمان وإخفاؤه عن المستخدمين.`);
      await refreshStats();
    }
  };

  const handleSwapExerciseOrder = async (exA: Exercise, exB: Exercise) => {
    const supabase = createClient();
    const orderA = exA.order_index;
    const orderB =
      exB.order_index === exA.order_index
        ? exB.order_index + 1
        : exB.order_index;

    const [{ error: errA }, { error: errB }] = await Promise.all([
      supabase
        .from("exercises")
        .update({ order_index: orderB })
        .eq("id", exA.id),
      supabase
        .from("exercises")
        .update({ order_index: orderA })
        .eq("id", exB.id),
    ]);

    if (!errA && !errB) {
      setExercises((prev) =>
        prev.map((e) => {
          if (e.id === exA.id) return { ...e, order_index: orderB };
          if (e.id === exB.id) return { ...e, order_index: orderA };
          return e;
        })
      );
      setFeedback("تم حفظ الترتيب الجديد للتمارين.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            إدارة نظام التدريب
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            مركز التحكم الكامل لمكتبة الـ 12 فئة، الفيديوهات عبر Supabase Storage، الإحماء، التهدئة، الخطط الـ 6، والبدائل.
          </p>
        </div>

        {activeTab === "library" && (
          <button
            type="button"
            onClick={openCreateExercise}
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
          >
            <Plus className="h-4 w-4" />
            إضافة تمرين جديد
          </button>
        )}
      </div>

      {/* 1. Training Statistics Dashboard (Real Live Counts) */}
      <section className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-9">
        {[
          { label: "المكتبة المعتمدة", value: stats.total_exercises, accent: true },
          {
            label: "التمارين الأساسية",
            value: stats.basic_exercises_count ?? groupCounts.basic,
          },
          { label: "حركات الإحماء", value: stats.warmup_exercises_count },
          { label: "حركات التهدئة", value: stats.cooldown_exercises_count },
          { label: "بفيديو مرفوع", value: stats.exercises_with_video },
          { label: "بدون فيديو", value: stats.exercises_without_video },
          { label: "فيديوهات معتمدة", value: stats.approved_videos, accent: true },
          { label: "الخطط الأساسية", value: stats.total_plans },
          { label: "قواعد البدائل", value: stats.alternatives_count },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-white/10 bg-[#1A1F29] p-3 text-center"
          >
            <p className="text-[10px] text-[#9CA3AF]">{card.label}</p>
            <p
              className={`font-numeric mt-1 text-lg font-extrabold ${
                card.accent ? "text-[#C8FF00]" : "text-white"
              }`}
            >
              {card.value}
            </p>
          </div>
        ))}
      </section>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          {feedback}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "covers", label: "إدارة صور أغلفة التمارين", icon: ImageIcon },
          {
            key: "videos",
            label: `إدارة فيديوهات التمارين (${activeNonArchivedExercises.length})`,
            icon: Film,
          },
          { key: "library", label: "مكتبة التمارين", icon: Dumbbell },
          { key: "plans", label: "الخطط والمدد (20/40/60)", icon: CalendarRange },
          { key: "warmup", label: "إدارة الإحماء", icon: Flame },
          { key: "cooldown", label: "إدارة التهدئة", icon: Sparkles },
          {
            key: "alternatives",
            label: "القيود والبدائل وإعدادات الراحة",
            icon: ShieldAlert,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() =>
                setActiveTab(
                  tab.key as
                    | "covers"
                    | "videos"
                    | "library"
                    | "plans"
                    | "warmup"
                    | "cooldown"
                    | "alternatives"
                )
              }
              className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition ${
                active
                  ? "bg-[#C8FF00] text-[#0E1117]"
                  : "border border-white/10 bg-[#1A1F29] text-[#9CA3AF] hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "covers" && (
        <AdminWorkoutCoversSection initialOverrides={initialWorkoutCovers} />
      )}

      {activeTab === "videos" && (
        <AdminExerciseVideosSection
          exercises={exercises}
          signedMap={signedMap}
          onOpenAdvancedEditor={(ex) => setVideoTarget(ex)}
          onExerciseUpdated={(updated, newUrl) => {
            setExercises((prev) =>
              prev.map((e) => (e.id === updated.id ? updated : e))
            );
            setSignedMap((prev) => {
              const next = { ...prev };
              if (updated.video_storage_path && newUrl) {
                next[updated.video_storage_path] = newUrl;
              }
              return next;
            });
            void refreshStats();
          }}
        />
      )}

      {/* Tab 1: Exercise Library & Video Management */}
      {activeTab === "library" && (
        <div className="space-y-4">
          {/* Movement Type Sub-Tabs (Strict distinction: Basic vs Warmup vs Cooldown vs Archived) */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              {
                key: "all" as const,
                label: `الكل (${activeNonArchivedExercises.length})`,
              },
              {
                key: "basic" as const,
                label: `التمارين الأساسية (${groupCounts.basic})`,
              },
              {
                key: "warmup" as const,
                label: `حركات الإحماء (${groupCounts.warmup})`,
              },
              {
                key: "cooldown" as const,
                label: `حركات التهدئة (${groupCounts.cooldown})`,
              },
              {
                key: "archived" as const,
                label: `المؤرشفة (${groupCounts.archived})`,
              },
            ].map((grp) => (
              <button
                key={grp.key}
                type="button"
                onClick={() => {
                  setGroupFilter(grp.key);
                  setCategoryFilter("all");
                  setPage(1);
                }}
                className={`min-h-[36px] cursor-pointer rounded-xl border px-3.5 text-xs font-bold transition ${
                  groupFilter === grp.key
                    ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                    : "border-white/10 bg-[#1A1F29] text-[#9CA3AF] hover:text-white"
                }`}
              >
                {grp.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 md:grid-cols-12">
            <div className="relative md:col-span-4">
              <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="بحث بالاسم العربي أو الإنجليزي..."
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value as "all" | ExerciseCategory);
                  setPage(1);
                }}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
              >
                <option value="all">كل الفئات</option>
                {EXERCISE_CATEGORIES.filter((c) => {
                  if (groupFilter === "warmup") return c.id === "warmup";
                  if (groupFilter === "cooldown") return c.id === "cooldown";
                  if (groupFilter === "basic") {
                    return c.id !== "warmup" && c.id !== "cooldown";
                  }
                  return true;
                }).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.order}. {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={levelFilter}
                onChange={(e) => {
                  setLevelFilter(
                    e.target.value as "all" | "level_all" | FitnessLevel
                  );
                  setPage(1);
                }}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
              >
                <option value="all">كل المستويات</option>
                <option value="level_all">عام (جميع المستويات)</option>
                <option value="beginner">مبتدئ</option>
                <option value="intermediate">متوسط</option>
                <option value="advanced">متقدم</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                value={videoFilter}
                onChange={(e) => {
                  setVideoFilter(e.target.value as "all" | VideoStatus);
                  setPage(1);
                }}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2.5 text-xs text-white"
              >
                <option value="all">كل حالات الفيديو</option>
                {Object.entries(VIDEO_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <section className="rounded-3xl border border-white/10 bg-[#1A1F29]">
            <div className="divide-y divide-white/5">
              {pagedExercises.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#9CA3AF]">
                  لا توجد تمارين مطابقة للبحث الحالي.
                </div>
              ) : (
                pagedExercises.map((ex) => {
                  const hasVideo = Boolean(
                    ex.video_url || ex.media_url || ex.video_storage_path
                  );
                  const videoState = ex.video_status ?? "none";
                  const pubState =
                    ex.status ??
                    (ex.is_published === false ? "draft" : "published");
                  const isMenuOpen = openMenuId === ex.id;

                  return (
                    <div
                      key={ex.id}
                      draggable={groupFilter !== "archived"}
                      onDragStart={() => setDragExerciseId(ex.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragExerciseId && dragExerciseId !== ex.id) {
                          const dragged = exercises.find(
                            (item) => item.id === dragExerciseId
                          );
                          if (dragged) {
                            void handleSwapExerciseOrder(dragged, ex);
                          }
                        }
                        setDragExerciseId(null);
                      }}
                      className="flex flex-wrap items-center justify-between gap-3 p-4 transition hover:bg-white/[0.02]"
                    >
                      {/* Card Info: Drag icon + Order # + Name (AR/EN) + Category & Level + Video Status */}
                      <div className="flex min-w-0 items-center gap-3">
                        <GripVertical
                          className="h-4 w-4 shrink-0 cursor-grab text-[#9CA3AF]"
                          aria-label="اسحب لإعادة الترتيب"
                        />
                        <span className="font-numeric flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0E1117] text-xs font-bold text-[#C8FF00]">
                          {ex.order_index}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <p className="truncate font-heading text-sm font-bold text-white">
                            {ex.name_ar}{" "}
                            {ex.name_en && (
                              <span
                                dir="ltr"
                                className="text-xs font-normal text-[#9CA3AF]"
                              >
                                ({ex.name_en})
                              </span>
                            )}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="rounded-full bg-[#0E1117] px-2 py-0.5 text-[#C8FF00]">
                              {CATEGORY_LABEL_MAP[ex.category ?? "full_body"]}
                            </span>
                            <span className="rounded-full bg-[#0E1117] px-2 py-0.5 text-white">
                              {LEVEL_LABELS[ex.difficulty ?? "beginner"]}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 font-bold ${
                                !hasVideo
                                  ? "bg-white/5 text-[#9CA3AF]"
                                  : videoState === "approved"
                                    ? "bg-[#C8FF00]/15 text-[#C8FF00]"
                                    : "bg-amber-500/15 text-amber-300"
                              }`}
                            >
                              {hasVideo
                                ? VIDEO_STATUS_LABELS[videoState]
                                : "لم يُرفع فيديو"}
                            </span>
                            {pubState !== "published" && (
                              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">
                                {EXERCISE_STATUS_LABELS[pubState]}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Simplified Action Buttons ONLY: Eye (Preview), Edit, Video, Overflow Menu (3 dots) */}
                      <div className="relative flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewTarget(ex)}
                          title="معاينة التمرين"
                          aria-label="معاينة التمرين"
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white hover:border-[#C8FF00]/50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditExercise(ex)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-2.5 text-[11px] font-semibold text-white hover:border-white/30"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>تعديل</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setVideoTarget(ex)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-2.5 text-[11px] font-bold text-[#C8FF00] hover:bg-[#C8FF00]/20"
                        >
                          <Video className="h-3.5 w-3.5" />
                          <span>{hasVideo ? "إدارة الفيديو" : "إضافة فيديو"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenuId(isMenuOpen ? null : ex.id)
                          }
                          title="خيارات إضافية"
                          aria-label="خيارات إضافية"
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-[#9CA3AF] hover:text-white"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>

                        {isMenuOpen && (
                          <div className="absolute left-0 top-10 z-30 w-44 rounded-2xl border border-white/15 bg-[#0E1117] p-1.5 shadow-2xl">
                            <button
                              type="button"
                              onClick={() =>
                                void handleToggleExerciseStatus(ex)
                              }
                              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-right text-[11px] text-white hover:bg-white/5"
                            >
                              <Check className="h-3.5 w-3.5 text-[#C8FF00]" />
                              <span>
                                {pubState === "archived"
                                  ? "إلغاء الأرشفة والنشر"
                                  : pubState === "published"
                                    ? "تعطيل التمرين"
                                    : "تفعيل ونشر التمرين"}
                              </span>
                            </button>

                            {pubState !== "archived" && (
                              <button
                                type="button"
                                onClick={() => void handleQuickArchive(ex)}
                                className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-right text-[11px] text-amber-300 hover:bg-white/5"
                              >
                                <Archive className="h-3.5 w-3.5" />
                                <span>أرشفة التمرين</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => void openSafeDeleteModal(ex)}
                              className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-right text-[11px] text-red-300 hover:bg-red-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>حذف التمرين</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-white/10 px-4 py-3 text-xs text-[#9CA3AF]">
                <span>
                  صفحة <span className="font-numeric text-white">{page}</span>{" "}
                  من{" "}
                  <span className="font-numeric text-white">{totalPages}</span>{" "}
                  ({filteredExercises.length} تمرين)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === "plans" && (
        <TrainingPlansTab
          initialPrograms={initialPrograms}
          initialProgramDays={initialProgramDays}
          initialProgramDayExercises={initialProgramDayExercises}
          initialWorkouts={initialWorkouts}
          initialWorkoutExercises={initialWorkoutExercises}
          exercises={activeNonArchivedExercises}
          warmups={initialWarmups}
          cooldowns={initialCooldowns}
        />
      )}

      {(activeTab === "warmup" ||
        activeTab === "cooldown" ||
        activeTab === "alternatives") && (
        <TrainingRoutinesAndRestTab
          mode={activeTab}
          exercises={activeNonArchivedExercises}
          initialWarmups={initialWarmups}
          initialWarmupItems={initialWarmupItems}
          initialCooldowns={initialCooldowns}
          initialCooldownItems={initialCooldownItems}
          initialAlternatives={initialAlternatives}
          initialSettings={initialSettings}
        />
      )}

      {/* Exercise Preview Modal (Eye Icon) */}
      {previewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-4">
          <div className="my-6 w-full max-w-lg space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-5">
            <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h3 className="font-heading text-lg font-bold text-white">
                  {previewTarget.name_ar}
                </h3>
                {previewTarget.name_en && (
                  <p dir="ltr" className="text-right text-xs text-[#9CA3AF]">
                    {previewTarget.name_en}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {previewTarget.video_url ||
            previewTarget.media_url ||
            (previewTarget.video_storage_path &&
              signedMap[previewTarget.video_storage_path]) ? (
              <ExerciseVideoFrame
                src={
                  previewTarget.video_url ||
                  previewTarget.media_url ||
                  (previewTarget.video_storage_path
                    ? signedMap[previewTarget.video_storage_path]
                    : null)
                }
                title={previewTarget.name_ar}
                autoPlay
                trimStart={previewTarget.video_trim_start}
                trimEnd={previewTarget.video_trim_end}
                zoom={previewTarget.video_zoom}
                offsetX={previewTarget.video_offset_x}
                offsetY={previewTarget.video_offset_y}
              />
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-4 text-center text-xs text-[#9CA3AF]">
                لم يُرفع فيديو لهذا التمرين بعد — يمكنك إضافته من زر «إضافة فيديو».
              </div>
            )}

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="rounded-lg bg-[#0E1117] px-2.5 py-1 text-[#C8FF00]">
                {CATEGORY_LABEL_MAP[previewTarget.category ?? "full_body"]}
              </span>
              <span className="rounded-lg bg-[#0E1117] px-2.5 py-1 text-white">
                {LEVEL_LABELS[previewTarget.difficulty ?? "beginner"]}
              </span>
              <span className="font-numeric rounded-lg bg-[#0E1117] px-2.5 py-1 text-white">
                {previewTarget.default_sets ?? 3} مجموعات ×{" "}
                {previewTarget.default_reps
                  ? `${previewTarget.default_reps} تكرار`
                  : `${previewTarget.default_duration_seconds ?? previewTarget.work_seconds}ث`}
              </span>
            </div>

            {(previewTarget.description_ar || previewTarget.instructions) && (
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs leading-relaxed text-[#9CA3AF]">
                <p className="mb-1 font-bold text-white">طريقة الأداء:</p>
                <p>{previewTarget.description_ar || previewTarget.instructions}</p>
              </div>
            )}

            {previewTarget.execution_steps &&
              previewTarget.execution_steps.length > 0 && (
                <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs text-[#9CA3AF]">
                  <p className="mb-1 font-bold text-white">خطوات التنفيذ:</p>
                  <ol className="list-decimal space-y-1 pr-4">
                    {previewTarget.execution_steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>
              )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const t = previewTarget;
                  setPreviewTarget(null);
                  setVideoTarget(t);
                }}
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
              >
                {previewTarget.video_storage_path ? "إدارة الفيديو" : "إضافة فيديو"}
              </button>
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                className="min-h-[40px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-white"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete & Archive Verification Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-5">
            <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h3 className="font-heading text-base font-bold text-white">
                  حذف التمرين: «{deleteTarget.name_ar}»
                </h3>
                {deleteTarget.name_en && (
                  <p dir="ltr" className="text-right text-[11px] text-[#9CA3AF]">
                    {deleteTarget.name_en}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#9CA3AF]">
              تنبيه: حذف التمرين قد يؤثر على الخطط أو الجلسات المرتبطة به. يتم الآن
              فحص جميع الارتباطات في قاعدة البيانات قبل السماح بالحذف.
            </p>

            {deleteInspectLoading ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl bg-[#0E1117] p-5 text-xs text-[#9CA3AF]">
                <Loader2 className="h-4 w-4 animate-spin text-[#C8FF00]" />
                <span>جارٍ فحص ارتباطات الخطط وسجلات الإنجاز...</span>
              </div>
            ) : deleteInspect ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">ارتباطات الخطط والأيام:</span>
                    <span className="font-numeric font-bold text-white">
                      {deleteInspect.workout_exercises_count +
                        deleteInspect.warmup_links_count +
                        deleteInspect.cooldown_links_count +
                        deleteProgramDayLinksCount}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">سجلات الإنجاز:</span>
                    <span className="font-numeric font-bold text-white">
                      {deleteInspect.workout_logs_count}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">قواعد البدائل:</span>
                    <span className="font-numeric font-bold text-white">
                      {deleteInspect.alternatives_count}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">ملف فيديو:</span>
                    <span className="font-bold text-white">
                      {deleteInspect.has_video ? "نعم" : "لا"}
                    </span>
                  </div>
                </div>

                {deleteInspect.can_hard_delete ? (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                    لا توجد خطط أو سجلات إنجاز تاريخية مرتبطة بهذا التمرين. يمكنك
                    حذفه نهائياً أو أرشفته بأمان.
                  </div>
                ) : (
                  <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
                    هذا التمرين مرتبط بخطط أو جلسات أو سجلات إنجاز مستخدمين؛ لا
                    يمكن حذفه نهائياً حفاظاً على العلاقات والبيانات التاريخية. يمكنك
                    أرشفته بأمان ليختفي من مكتبة المستخدمين والخطط الجديدة.
                  </div>
                )}
              </div>
            ) : null}

            {deleteModalError && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {deleteModalError}
              </div>
            )}

            <div className="flex flex-col gap-2">
              {deleteInspect?.can_hard_delete && (
                <button
                  type="button"
                  disabled={deleteExecuting}
                  onClick={() => void executeSafeDeleteOrArchive("delete")}
                  className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-red-500/90 text-xs font-bold text-white disabled:opacity-50"
                >
                  {deleteExecuting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  <span>تأكيد الحذف النهائي</span>
                </button>
              )}

              <button
                type="button"
                disabled={deleteExecuting || deleteInspectLoading}
                onClick={() => void executeSafeDeleteOrArchive("archive")}
                className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117] disabled:opacity-50"
              >
                <Archive className="h-4 w-4" />
                <span>أرشفة وتعطيل التمرين بأمان</span>
              </button>

              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] w-full cursor-pointer rounded-xl border border-white/15 text-xs text-[#9CA3AF]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Video Editor Modal */}
      {videoTarget && (
        <AdminVideoEditorModal
          exercise={videoTarget}
          existingSignedUrl={
            videoTarget.video_storage_path
              ? signedMap[videoTarget.video_storage_path] ?? null
              : null
          }
          onClose={() => setVideoTarget(null)}
          onSaved={(updated, newUrl) => {
            const oldPath = videoTarget.video_storage_path;
            setExercises((prev) =>
              prev.map((e) => (e.id === updated.id ? updated : e))
            );
            setSignedMap((prev) => {
              const next = { ...prev };
              if (oldPath && oldPath !== updated.video_storage_path) {
                delete next[oldPath];
              }
              if (updated.video_storage_path && newUrl) {
                next[updated.video_storage_path] = newUrl;
              }
              return next;
            });
            setVideoTarget(null);
            setFeedback("تم حفظ تغييرات الفيديو في Supabase Storage.");
            void refreshStats();
          }}
        />
      )}

      {/* Full 23-Field Exercise Form Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4">
          <div className="my-6 w-full max-w-2xl rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                {editing ? "تعديل بيانات التمرين" : "إضافة تمرين جديد للمكتبة"}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  1. الاسم العربي
                </label>
                <input
                  type="text"
                  value={fNameAr}
                  onChange={(e) => setFNameAr(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  2. الاسم الإنجليزي
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={fNameEn}
                  onChange={(e) => setFNameEn(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  3. القسم (Category)
                </label>
                <select
                  value={fCategory}
                  onChange={(e) =>
                    setFCategory(e.target.value as ExerciseCategory)
                  }
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  {EXERCISE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.order}. {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  4. العضلات المستهدفة (مفصولة بفاصلة)
                </label>
                <input
                  type="text"
                  value={fPrimaryMuscle}
                  onChange={(e) => setFPrimaryMuscle(e.target.value)}
                  placeholder="الصدر، الأكتاف، الذراعين"
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  المعرّف البرمجي (Slug)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={fSlug}
                  onChange={(e) => setFSlug(e.target.value)}
                  placeholder="bodyweight-squats"
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  نوع التمرين (Exercise Type)
                </label>
                <select
                  value={fExerciseType}
                  onChange={(e) => setFExerciseType(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  <option value="warmup">إحماء (warmup)</option>
                  <option value="cardio">كارديو وحرق دهون (cardio)</option>
                  <option value="strength">قوة وبناء عضلات (strength)</option>
                  <option value="core">بطن وجذع (core)</option>
                  <option value="mobility">مرونة (mobility)</option>
                  <option value="cooldown">تهدئة وإطالة (cooldown)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[#9CA3AF]">
                  5. العضلات الثانوية (مفصولة بفاصلة)
                </label>
                <input
                  type="text"
                  value={fSecondaryMuscles}
                  onChange={(e) => setFSecondaryMuscles(e.target.value)}
                  placeholder="الترايسبس، الأكتاف الأمامية"
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[#9CA3AF]">
                  6. وصف الأداء بالعربية
                </label>
                <textarea
                  rows={2}
                  value={fDescAr}
                  onChange={(e) => setFDescAr(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  7. خطوات التنفيذ (سطر لكل خطوة)
                </label>
                <textarea
                  rows={3}
                  value={fStepsText}
                  onChange={(e) => setFStepsText(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  8. الأخطاء الشائعة
                </label>
                <textarea
                  rows={3}
                  value={fMistakes}
                  onChange={(e) => setFMistakes(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[#9CA3AF]">9. المستوى</label>
                <select
                  value={fLevel}
                  onChange={(e) =>
                    setFLevel(e.target.value as "all" | FitnessLevel)
                  }
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  <option value="all">جميع المستويات (all)</option>
                  <option value="beginner">مبتدئ (beginner)</option>
                  <option value="intermediate">متوسط (intermediate)</option>
                  <option value="advanced">متقدم (advanced)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  10. نوع الحركة و11. التأثير
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={fMovementType}
                    onChange={(e) => setFMovementType(e.target.value)}
                    className="min-h-[40px] rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                  >
                    <option value="push">دفع (Push)</option>
                    <option value="pull">سحب (Pull)</option>
                    <option value="squat">قرفصاء (Squat)</option>
                    <option value="hinge">مفصل الورك (Hinge)</option>
                    <option value="core">جذع (Core)</option>
                    <option value="cardio">كارديو</option>
                    <option value="compound">مركب</option>
                    <option value="isolation">عزل</option>
                    <option value="mobility">إحماء وحركة</option>
                    <option value="stretch">إطالة</option>
                  </select>
                  <select
                    value={fImpact}
                    onChange={(e) =>
                      setFImpact(e.target.value as "low" | "moderate" | "high")
                    }
                    className="min-h-[40px] rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                  >
                    <option value="low">تأثير منخفض</option>
                    <option value="moderate">تأثير متوسط</option>
                    <option value="high">تأثير مرتفع</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 sm:col-span-2">
                <label className="flex cursor-pointer items-center gap-2 text-white">
                  <input
                    type="checkbox"
                    checked={fRequiresJump}
                    onChange={(e) => setFRequiresJump(e.target.checked)}
                    className="accent-[#C8FF00]"
                  />
                  12. يحتاج إلى قفز
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-white">
                  <input
                    type="checkbox"
                    checked={fNeedsItem}
                    onChange={(e) => setFNeedsItem(e.target.checked)}
                    className="accent-[#C8FF00]"
                  />
                  13. يحتاج أداة منزلية بسيطة
                </label>
              </div>

              {fNeedsItem && (
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    value={fItemNote}
                    onChange={(e) => setFItemNote(e.target.value)}
                    placeholder="توضيح الأداة المنزلية (منشفة، قطعة قماش...)"
                    className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white"
                  />
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[#9CA3AF]">
                  14. القيود الحركية المتعارضة مع التمرين
                </label>
                <div className="flex flex-wrap gap-2">
                  {RESTRICTIONS.map((r) => {
                    const active = fRestricted.includes(r);
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() =>
                          setFRestricted((prev) =>
                            active
                              ? prev.filter((i) => i !== r)
                              : [...prev, r]
                          )
                        }
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 ${
                          active
                            ? "border-[#FF6B00] bg-[#FF6B00]/15 text-[#FF6B00]"
                            : "border-white/15 bg-[#0E1117] text-[#9CA3AF]"
                        }`}
                      >
                        {active && <Check className="h-3 w-3" />}
                        {RESTRICTION_LABELS[r]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[#9CA3AF]">
                  15. البديل الآمن الأقل تأثيراً (بدون قفز)
                </label>
                <select
                  value={fSafeAltSlug}
                  onChange={(e) => setFSafeAltSlug(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                >
                  <option value="">بدون بديل آمن محدد</option>
                  {activeNonArchivedExercises
                    .filter((e) => Boolean(e.slug) && e.id !== editing?.id)
                    .map((e) => (
                      <option key={e.id} value={e.slug!}>
                        {e.name_ar} ({e.slug})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[10px] text-[#9CA3AF]">
                    16. المجموعات الافتراضية
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={fSets}
                    onChange={(e) => setFSets(Number(e.target.value))}
                    className="font-numeric min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-[#9CA3AF]">
                    17. التكرارات / المدة المعروضة
                  </label>
                  <input
                    type="text"
                    value={fRepsOrSecLabel}
                    onChange={(e) => setFRepsOrSecLabel(e.target.value)}
                    placeholder="40 ثانية أو 10-12 تكرار"
                    className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-[#9CA3AF]">
                    مدة العمل (ث)
                  </label>
                  <input
                    type="number"
                    min={5}
                    value={fDurationSec}
                    onChange={(e) => setFDurationSec(e.target.value)}
                    className="font-numeric min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-[#9CA3AF]">
                    18. الراحة (ث)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={fRestSec}
                    onChange={(e) => setFRestSec(Number(e.target.value))}
                    className="font-numeric min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  تفعيل التمرين في المنصة
                </label>
                <label className="flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-[#0E1117] px-3 text-white">
                  <input
                    type="checkbox"
                    checked={fIsActive}
                    onChange={(e) => {
                      setFIsActive(e.target.checked);
                      if (e.target.checked && fStatus === "inactive") {
                        setFStatus("published");
                      }
                    }}
                    className="accent-[#C8FF00]"
                  />
                  <span>{fIsActive ? "مفعّل (نشط)" : "موقوف"}</span>
                </label>
              </div>
              <div>
                <label className="mb-1 block text-[#9CA3AF]">
                  الترتيب وحالة النشر
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    value={fOrderIndex}
                    onChange={(e) => setFOrderIndex(Number(e.target.value))}
                    className="font-numeric min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                  />
                  <select
                    value={fStatus}
                    onChange={(e) =>
                      setFStatus(e.target.value as ExercisePublishStatus)
                    }
                    className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-white"
                  >
                    <option value="published">منشور</option>
                    <option value="draft">مسودة</option>
                    <option value="inactive">غير نشط</option>
                  </select>
                </div>
              </div>
            </div>

            {editing && (
              <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs">
                <span className="text-[#9CA3AF]">
                  20–21. الفيديو:{" "}
                  <strong className="text-white">
                    {VIDEO_STATUS_LABELS[editing.video_status ?? "none"]}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setVideoTarget(editing);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#C8FF00]/15 px-3 py-1.5 font-bold text-[#C8FF00]"
                >
                  <Film className="h-3.5 w-3.5" /> فتح استوديو الفيديو
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveExercise()}
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
              >
                {saving ? "جارٍ الحفظ..." : "حفظ التمرين"}
              </button>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-h-[42px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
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
