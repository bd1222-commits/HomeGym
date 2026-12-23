"use client";

import { useMemo, useState } from "react";
import {
  Check,
  Film,
  Link2,
  Loader2,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { LEVEL_LABELS } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import { CATEGORY_LABEL_MAP } from "@/lib/training/constants";
import {
  EXERCISE_VIDEO_BUCKET,
  formatSupabaseError,
  TRAINING_VIDEO_BUCKET,
} from "@/lib/training/storage";
import type { Exercise } from "@/types/database";

interface AdminExerciseVideosSectionProps {
  exercises: Exercise[];
  signedMap: Record<string, string>;
  onExerciseUpdated: (updated: Exercise, newSignedUrl: string | null) => void;
  onOpenAdvancedEditor?: (exercise: Exercise) => void;
}

type VideoPresenceFilter = "all" | "without_video" | "with_video";

function normalizeVideoInputUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

function isImageMediaUrl(url: string): boolean {
  const lower = url.toLowerCase().split("?")[0];
  return (
    lower.endsWith(".gif") ||
    lower.endsWith(".webp") ||
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg")
  );
}

export function AdminExerciseVideosSection({
  exercises,
  signedMap,
  onExerciseUpdated,
  onOpenAdvancedEditor,
}: AdminExerciseVideosSectionProps) {
  const activeExercises = useMemo(
    () => exercises.filter((ex) => ex.status !== "archived"),
    [exercises]
  );

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<VideoPresenceFilter>("all");
  const [urlInputs, setUrlInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const counts = useMemo(() => {
    let withVideo = 0;
    let withoutVideo = 0;
    for (const ex of activeExercises) {
      const hasAny = Boolean(
        ex.video_url?.trim() ||
          ex.media_url?.trim() ||
          ex.video_storage_path?.trim()
      );
      if (hasAny) withVideo += 1;
      else withoutVideo += 1;
    }
    return {
      total: activeExercises.length,
      withVideo,
      withoutVideo,
    };
  }, [activeExercises]);

  const filteredExercises = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeExercises.filter((ex) => {
      const hasAny = Boolean(
        ex.video_url?.trim() ||
          ex.media_url?.trim() ||
          ex.video_storage_path?.trim()
      );
      if (filter === "without_video" && hasAny) return false;
      if (filter === "with_video" && !hasAny) return false;

      if (q) {
        const matchesAr = ex.name_ar.toLowerCase().includes(q);
        const matchesEn = (ex.name_en || "").toLowerCase().includes(q);
        const matchesSlug = (ex.slug || "").toLowerCase().includes(q);
        const matchesMuscle = (ex.target_muscle || "").toLowerCase().includes(q);
        if (!matchesAr && !matchesEn && !matchesSlug && !matchesMuscle) {
          return false;
        }
      }
      return true;
    });
  }, [activeExercises, filter, search]);

  const resolvePreviewUrl = (ex: Exercise): string | null => {
    if (ex.video_url?.trim()) return ex.video_url.trim();
    if (ex.media_url?.trim()) return ex.media_url.trim();
    const signed = ex.video_storage_path
      ? signedMap[ex.video_storage_path]
      : undefined;
    return signed || null;
  };

  const handleSaveVideoUrl = async (ex: Exercise) => {
    setErrorMsg(null);
    setFeedback(null);

    const draftValue =
      urlInputs[ex.id] ?? ex.video_url ?? ex.media_url ?? "";
    const trimmed = draftValue.trim();

    if (trimmed.length > 0 && !normalizeVideoInputUrl(trimmed)) {
      setErrorMsg("أدخل رابط فيديو صالحاً يبدأ بـ https:// أو /");
      return;
    }

    setBusyId(ex.id);
    try {
      const supabase = createClient();
      const nextUrl = trimmed.length > 0 ? trimmed : null;
      const nextStatus = nextUrl
        ? "approved"
        : ex.video_storage_path
          ? ex.video_status ?? "uploaded"
          : "none";

      const { data: updatedRow, error } = await supabase
        .from("exercises")
        .update({
          video_url: nextUrl,
          media_url: nextUrl,
          video_status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", ex.id)
        .select("*")
        .single();

      if (error) throw error;
      if (!updatedRow) {
        throw new Error(
          "لم يُرجع Supabase الصف المحدّث من جدول exercises (تحقق من سياسات RLS)."
        );
      }

      onExerciseUpdated(
        updatedRow as Exercise,
        ex.video_storage_path ? signedMap[ex.video_storage_path] ?? null : null
      );
      setFeedback(
        nextUrl
          ? `تم حفظ رابط فيديو «${ex.name_ar}» في video_url بنجاح.`
          : `تم مسح رابط الفيديو لـ «${ex.name_ar}».`
      );
    } catch (err) {
      setErrorMsg(
        formatSupabaseError(err, "تعذر حفظ رابط الفيديو في Supabase.")
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleUploadVideoFile = async (ex: Exercise, file: File) => {
    setErrorMsg(null);
    setFeedback(null);

    const lowerName = file.name.toLowerCase();
    const isValidExt =
      lowerName.endsWith(".mp4") ||
      lowerName.endsWith(".webm") ||
      lowerName.endsWith(".mov") ||
      file.type === "video/mp4" ||
      file.type === "video/webm" ||
      file.type === "video/quicktime";

    if (!isValidExt) {
      setErrorMsg("يُسمح برفع ملفات فيديو MP4 أو WebM أو MOV فقط.");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setErrorMsg("الحد الأقصى لحجم الفيديو 100 ميجابايت.");
      return;
    }

    setBusyId(ex.id);
    try {
      const supabase = createClient();
      const ext = lowerName.endsWith(".webm")
        ? "webm"
        : lowerName.endsWith(".mov")
          ? "mov"
          : "mp4";

      const safeSlug = (ex.slug || ex.id).replace(/[^a-zA-Z0-9_-]/g, "_");
      const nextPath = `${safeSlug}-${Date.now()}.${ext}`;

      // Upload directly from the browser to Supabase Storage bucket `exercise-videos`
      const { error: uploadErr } = await supabase.storage
        .from(EXERCISE_VIDEO_BUCKET)
        .upload(nextPath, file, {
          contentType:
            file.type || (ext === "webm" ? "video/webm" : "video/mp4"),
          upsert: true,
        });

      if (uploadErr) throw uploadErr;

      const {
        data: { publicUrl },
      } = supabase.storage.from(EXERCISE_VIDEO_BUCKET).getPublicUrl(nextPath);

      if (!publicUrl) {
        throw new Error(
          "تم الرفع إلى exercise-videos لكن تعذر توليد publicUrl."
        );
      }

      const { data: updatedRow, error: updateErr } = await supabase
        .from("exercises")
        .update({
          video_url: publicUrl,
          media_url: publicUrl,
          video_status: "approved",
          updated_at: new Date().toISOString(),
        })
        .eq("id", ex.id)
        .select("*")
        .single();

      if (updateErr) throw updateErr;
      if (!updatedRow) {
        throw new Error(
          "لم يُرجع Supabase الصف المحدّث من جدول exercises (تحقق من سياسات RLS)."
        );
      }

      setUrlInputs((prev) => ({ ...prev, [ex.id]: publicUrl }));
      onExerciseUpdated(updatedRow as Exercise, null);
      setFeedback(
        `تم رفع فيديو «${ex.name_ar}» إلى exercise-videos وحفظه في video_url بنجاح.`
      );
    } catch (err) {
      setErrorMsg(
        formatSupabaseError(
          err,
          "تعذر رفع الفيديو إلى exercise-videos أو حفظه في Supabase."
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleClearVideo = async (ex: Exercise) => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyId(ex.id);
    try {
      const supabase = createClient();
      if (ex.video_storage_path) {
        const { count: otherRefs } = await supabase
          .from("exercises")
          .select("id", { count: "exact", head: true })
          .eq("video_storage_path", ex.video_storage_path)
          .neq("id", ex.id);
        if ((otherRefs ?? 0) === 0) {
          await supabase.storage
            .from(TRAINING_VIDEO_BUCKET)
            .remove([ex.video_storage_path]);
        }
      }

      const targetPublicUrl = ex.video_url || ex.media_url || "";
      const marker = `/storage/v1/object/public/${EXERCISE_VIDEO_BUCKET}/`;
      const markerIdx = targetPublicUrl.indexOf(marker);
      if (markerIdx !== -1) {
        const objPath = decodeURIComponent(
          targetPublicUrl.slice(markerIdx + marker.length).split("?")[0]
        );
        if (objPath) {
          const { count: otherUrlRefs } = await supabase
            .from("exercises")
            .select("id", { count: "exact", head: true })
            .eq("video_url", targetPublicUrl)
            .neq("id", ex.id);
          if ((otherUrlRefs ?? 0) === 0) {
            await supabase.storage
              .from(EXERCISE_VIDEO_BUCKET)
              .remove([objPath]);
          }
        }
      }

      const { data: updatedRow, error } = await supabase
        .from("exercises")
        .update({
          video_url: null,
          media_url: null,
          video_storage_path: null,
          video_status: "none",
          updated_at: new Date().toISOString(),
        })
        .eq("id", ex.id)
        .select("*")
        .single();

      if (error) throw error;

      setUrlInputs((prev) => ({ ...prev, [ex.id]: "" }));
      onExerciseUpdated(updatedRow as Exercise, null);
      setFeedback(`تمت إزالة فيديو «${ex.name_ar}».`);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر حذف الفيديو."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-[#161B22] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#C8FF00]/15 text-[#C8FF00]">
            <Film className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-heading text-base font-extrabold text-white">
              إدارة فيديوهات التمارين ({counts.total} تمريناً)
            </h2>
            <p className="text-xs text-[#9CA3AF]">
              ارفع فيديو لكل تمرين أو الصق رابط <code dir="ltr">video_url</code>{" "}
              مباشرة مع معاينة فورية وحفظ في جدول التمارين.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {[
            {
              id: "all" as const,
              label: `الكل (${counts.total})`,
            },
            {
              id: "without_video" as const,
              label: `بدون فيديو (${counts.withoutVideo})`,
            },
            {
              id: "with_video" as const,
              label: `بفيديو (${counts.withVideo})`,
            },
          ].map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`font-numeric min-h-[36px] cursor-pointer rounded-xl px-3 font-bold transition ${
                  active
                    ? "bg-[#C8FF00] text-[#0E1117]"
                    : "border border-white/10 bg-[#0E1117] text-[#9CA3AF] hover:text-white"
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث بالاسم العربي أو الإنجليزي أو العضلة أو المعرّف..."
          className="min-h-[42px] w-full rounded-2xl border border-white/15 bg-[#0E1117] pr-10 pl-4 text-xs text-white"
        />
      </div>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-2.5 text-xs font-semibold text-[#C8FF00]">
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-300">
          {errorMsg}
        </div>
      )}

      <div className="space-y-3">
        {filteredExercises.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E1117] p-8 text-center text-xs text-[#9CA3AF]">
            لا توجد تمارين مطابقة لبحثك أو الفلتر المختار.
          </div>
        ) : (
          filteredExercises.map((ex, idx) => {
            const previewUrl = resolvePreviewUrl(ex);
            const currentInput =
              urlInputs[ex.id] ?? ex.video_url ?? ex.media_url ?? "";
            const hasVideo = Boolean(
              ex.video_url?.trim() ||
                ex.media_url?.trim() ||
                ex.video_storage_path?.trim()
            );
            const isBusy = busyId === ex.id;

            return (
              <div
                key={ex.id}
                className="grid grid-cols-1 gap-3 rounded-2xl border border-white/10 bg-[#0E1117] p-3.5 md:grid-cols-[180px_1fr]"
              >
                {/* Instant Video/Image Preview */}
                <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-[#1A1F29]">
                  {previewUrl ? (
                    isImageMediaUrl(previewUrl) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={previewUrl}
                        alt={ex.name_ar}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <video
                        key={previewUrl}
                        src={previewUrl}
                        controls
                        muted
                        loop
                        playsInline
                        preload="metadata"
                        className="h-full w-full object-cover"
                      />
                    )
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[#9CA3AF]">
                      <Film className="h-5 w-5 opacity-60" />
                      <span className="text-[10px]">بدون فيديو بعد</span>
                    </div>
                  )}
                </div>

                {/* Details + URL + Upload Controls */}
                <div className="flex flex-col justify-between gap-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <p className="font-heading text-sm font-bold text-white">
                        <span className="font-numeric ml-1.5 text-xs text-[#C8FF00]">
                          #{ex.order_index || idx + 1}
                        </span>
                        {ex.name_ar}
                        {ex.name_en && (
                          <span
                            dir="ltr"
                            className="mr-2 text-xs font-normal text-[#9CA3AF]"
                          >
                            | {ex.name_en}
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="rounded-lg bg-[#161B22] px-2 py-0.5 text-[#9CA3AF]">
                          {CATEGORY_LABEL_MAP[ex.category ?? "full_body"] ??
                            ex.category}
                        </span>
                        <span className="rounded-lg bg-[#161B22] px-2 py-0.5 text-white">
                          {LEVEL_LABELS[ex.difficulty ?? "beginner"] ??
                            ex.difficulty}
                        </span>
                        <span
                          className={`rounded-lg px-2 py-0.5 font-bold ${
                            hasVideo
                              ? "bg-[#C8FF00]/15 text-[#C8FF00]"
                              : "bg-white/5 text-[#9CA3AF]"
                          }`}
                        >
                          {hasVideo ? "بفيديو" : "بدون فيديو"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {onOpenAdvancedEditor && (
                        <button
                          type="button"
                          onClick={() => onOpenAdvancedEditor(ex)}
                          className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-xl border border-white/15 bg-[#161B22] px-2.5 text-[11px] font-semibold text-white hover:border-[#C8FF00]/40"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>قص وتأطير</span>
                        </button>
                      )}
                      {hasVideo && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleClearVideo(ex)}
                          className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 text-[11px] font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>إزالة</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* URL Input + Save + Upload File */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[200px] flex-1">
                      <Link2 className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
                      <input
                        type="url"
                        dir="ltr"
                        value={currentInput}
                        onChange={(e) =>
                          setUrlInputs((prev) => ({
                            ...prev,
                            [ex.id]: e.target.value,
                          }))
                        }
                        placeholder="https://.../exercise.mp4"
                        className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#161B22] pr-8 pl-3 text-xs text-white"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSaveVideoUrl(ex)}
                      className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl bg-[#C8FF00] px-3.5 text-xs font-bold text-[#0E1117] disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>حفظ الرابط</span>
                    </button>

                    <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-3 text-xs font-bold text-[#C8FF00] hover:bg-[#C8FF00]/20">
                      <Upload className="h-3.5 w-3.5" />
                      <span>رفع فيديو</span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,.mp4,.webm"
                        disabled={isBusy}
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) void handleUploadVideoFile(ex, file);
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
