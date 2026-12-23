"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Film,
  Loader2,
  Move,
  Scissors,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import { VIDEO_STATUS_LABELS } from "@/lib/training/constants";
import {
  EXERCISE_VIDEO_BUCKET,
  formatSupabaseError,
  TRAINING_VIDEO_BUCKET,
} from "@/lib/training/storage";
import { createClient } from "@/lib/supabase/client";
import type { Exercise, VideoStatus } from "@/types/database";

interface AdminVideoEditorModalProps {
  exercise: Exercise;
  existingSignedUrl: string | null;
  onClose: () => void;
  onSaved: (updated: Exercise, newSignedUrl: string | null) => void;
}

export function AdminVideoEditorModal({
  exercise,
  existingSignedUrl,
  onClose,
  onSaved,
}: AdminVideoEditorModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    exercise.video_url || exercise.media_url || existingSignedUrl
  );
  const [durationSec, setDurationSec] = useState<number>(
    Number(exercise.video_duration_seconds) || 0
  );
  const [trimStart, setTrimStart] = useState<number>(
    Number(exercise.video_trim_start) || 0
  );
  const [trimEnd, setTrimEnd] = useState<number>(
    Number(exercise.video_trim_end) || 0
  );
  const [zoom, setZoom] = useState<number>(Number(exercise.video_zoom) || 1);
  const [offsetX, setOffsetX] = useState<number>(
    Number(exercise.video_offset_x) || 0
  );
  const [offsetY, setOffsetY] = useState<number>(
    Number(exercise.video_offset_y) || 0
  );
  const [videoStatus, setVideoStatus] = useState<VideoStatus>(
    exercise.video_status && exercise.video_status !== "none"
      ? exercise.video_status
      : "approved"
  );

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (file && previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [file, previewUrl]);

  // Enforce trim loop preview live inside the editor
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !previewUrl) return;
    const handleTimeUpdate = () => {
      if (trimEnd > trimStart && el.currentTime >= trimEnd) {
        el.currentTime = trimStart;
      } else if (el.currentTime < trimStart) {
        el.currentTime = trimStart;
      }
    };
    el.addEventListener("timeupdate", handleTimeUpdate);
    return () => el.removeEventListener("timeupdate", handleTimeUpdate);
  }, [previewUrl, trimEnd, trimStart]);

  const handleFileSelect = (selected: File) => {
    setErrorMsg(null);
    if (
      selected.type !== "video/mp4" &&
      !selected.name.toLowerCase().endsWith(".mp4")
    ) {
      setErrorMsg("يُسمح برفع ملفات فيديو MP4 فقط.");
      return;
    }
    if (selected.size > 50 * 1024 * 1024) {
      setErrorMsg("الحد الأقصى لحجم الفيديو 50 ميجابايت.");
      return;
    }

    if (previewUrl && previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }
    const blobUrl = URL.createObjectURL(selected);
    setFile(selected);
    setPreviewUrl(blobUrl);
    setTrimStart(0);
    setTrimEnd(0);
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setVideoStatus("uploaded");
  };

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(el.duration)) return;
    const dur = Math.round(el.duration * 10) / 10;
    setDurationSec(dur);
    setTrimEnd((prev) => (prev > 0 && prev <= dur ? prev : dur));
  };

  const handleSaveAndUpload = async () => {
    setErrorMsg(null);
    if (
      !file &&
      !exercise.video_url &&
      !exercise.media_url &&
      !exercise.video_storage_path
    ) {
      setErrorMsg("اختر ملف MP4 أولاً للمعاينة والرفع.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      let nextPublicUrl = exercise.video_url || exercise.media_url || null;

      if (file) {
        const ext = file.name.toLowerCase().endsWith(".webm") ? "webm" : "mp4";
        const safeSlug = (exercise.slug || exercise.id).replace(
          /[^a-zA-Z0-9_-]/g,
          "_"
        );
        const nextPath = `${safeSlug}-${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from(EXERCISE_VIDEO_BUCKET)
          .upload(nextPath, file, {
            contentType: file.type || "video/mp4",
            upsert: true,
          });
        if (uploadError) throw uploadError;

        const {
          data: { publicUrl },
        } = supabase.storage
          .from(EXERCISE_VIDEO_BUCKET)
          .getPublicUrl(nextPath);
        nextPublicUrl = publicUrl;
      }

      const effectiveDuration =
        trimEnd > trimStart
          ? Math.round((trimEnd - trimStart) * 10) / 10
          : durationSec || null;

      const { data: updatedRow, error: updateErr } = await supabase
        .from("exercises")
        .update({
          video_url: nextPublicUrl,
          media_url: nextPublicUrl,
          video_duration_seconds: effectiveDuration,
          video_trim_start: trimStart,
          video_trim_end: trimEnd > trimStart ? trimEnd : null,
          video_zoom: zoom,
          video_offset_x: offsetX,
          video_offset_y: offsetY,
          video_status:
            videoStatus === "none" ? "approved" : videoStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", exercise.id)
        .select("*")
        .single();

      if (updateErr) throw updateErr;

      await supabase.rpc("admin_write_audit_log", {
        p_action: file ? "upload_exercise_video" : "update_exercise_video",
        p_entity_type: "exercise",
        p_entity_id: exercise.id,
        p_old_values: {
          video_url: exercise.video_url ?? exercise.media_url ?? null,
        },
        p_new_values: {
          video_url: nextPublicUrl,
          video_status: videoStatus,
          trim_start: trimStart,
          trim_end: trimEnd,
          zoom,
        },
      });

      onSaved(updatedRow as Exercise, nextPublicUrl);
    } catch (err) {
      setErrorMsg(
        formatSupabaseError(
          err,
          "تعذر رفع الفيديو أو حفظه في Supabase."
        )
      );
    } finally {
      setSaving(false);
    }
  };

function extractBucketObjectPath(
  url: string | null | undefined,
  bucket: string
): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${bucket}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const raw = url.slice(idx + marker.length).split("?")[0];
  return raw ? decodeURIComponent(raw) : null;
}

  const handleDeleteVideo = async () => {
    const hasAny = Boolean(
      exercise.video_storage_path || exercise.video_url || exercise.media_url
    );
    if (!hasAny) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();

      // Remove from private training-videos bucket if present
      if (exercise.video_storage_path) {
        const { count: otherRefs } = await supabase
          .from("exercises")
          .select("id", { count: "exact", head: true })
          .eq("video_storage_path", exercise.video_storage_path)
          .neq("id", exercise.id);

        if ((otherRefs ?? 0) === 0) {
          await supabase.storage
            .from(TRAINING_VIDEO_BUCKET)
            .remove([exercise.video_storage_path]);
        }
      }

      // Remove from public exercise-videos bucket if present
      const publicObjPath =
        extractBucketObjectPath(exercise.video_url, EXERCISE_VIDEO_BUCKET) ||
        extractBucketObjectPath(exercise.media_url, EXERCISE_VIDEO_BUCKET);
      if (publicObjPath) {
        const publicBaseUrl =
          exercise.video_url || exercise.media_url || "";
        const { count: otherUrlRefs } = await supabase
          .from("exercises")
          .select("id", { count: "exact", head: true })
          .eq("video_url", publicBaseUrl)
          .neq("id", exercise.id);

        if ((otherUrlRefs ?? 0) === 0) {
          await supabase.storage
            .from(EXERCISE_VIDEO_BUCKET)
            .remove([publicObjPath]);
        }
      }

      await supabase
        .from("exercise_media")
        .update({ status: "inactive", updated_at: new Date().toISOString() })
        .eq("exercise_id", exercise.id);

      const { data: updatedRow, error } = await supabase
        .from("exercises")
        .update({
          video_url: null,
          media_url: null,
          video_storage_path: null,
          video_duration_seconds: null,
          video_trim_start: 0,
          video_trim_end: null,
          video_zoom: 1,
          video_offset_x: 0,
          video_offset_y: 0,
          video_status: "none",
          updated_at: new Date().toISOString(),
        })
        .eq("id", exercise.id)
        .select("*")
        .single();
      if (error) throw error;

      await supabase.rpc("admin_write_audit_log", {
        p_action: "delete_exercise_video",
        p_entity_type: "exercise",
        p_entity_id: exercise.id,
        p_old_values: {
          video_storage_path: exercise.video_storage_path,
          video_url: exercise.video_url ?? exercise.media_url ?? null,
        },
        p_new_values: { video_status: "none" },
      });

      onSaved(updatedRow as Exercise, null);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, "تعذر حذف الفيديو."));
    } finally {
      setDeleting(false);
    }
  };

  const clippedLength =
    trimEnd > trimStart
      ? Math.max(0, Math.round((trimEnd - trimStart) * 10) / 10)
      : durationSec;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-4">
      <div className="my-6 w-full max-w-xl rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h3 className="font-heading text-base font-bold text-white">
              استوديو فيديو التمرين (Supabase Storage)
            </h3>
            <p className="text-[11px] text-[#9CA3AF]">{exercise.name_ar}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Fixed Mobile Aspect Preview Container */}
        <div className="mx-auto w-full max-w-sm">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#C8FF00]/30 bg-black">
            {previewUrl ? (
              <video
                ref={videoRef}
                src={previewUrl}
                autoPlay
                loop
                muted
                playsInline
                onLoadedMetadata={handleLoadedMetadata}
                style={{
                  transform: `scale(${zoom}) translate(${offsetX}%, ${offsetY}%)`,
                  transformOrigin: "center center",
                }}
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-[#9CA3AF]">
                <Film className="h-8 w-8 text-[#C8FF00]/50" />
                <span>اختر ملف MP4 لمعاينة الإطار الثابت للجوال</span>
              </div>
            )}
          </div>
          <p className="mt-1.5 text-center text-[10px] text-[#9CA3AF]">
            معاينة حية: تشغيل تلقائي صامت متكرر (4:3 ثابت دون تمدد)
          </p>
        </div>

        {/* File Picker */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3">
          <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]">
            <Upload className="h-4 w-4" />
            <span>
              {exercise.video_url ||
              exercise.media_url ||
              exercise.video_storage_path
                ? "استبدال ملف MP4"
                : "اختيار ملف MP4"}
            </span>
            <input
              type="file"
              accept="video/mp4"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) handleFileSelect(picked);
              }}
            />
          </label>

          {file && (
            <span className="font-numeric text-[11px] text-[#C8FF00]">
              {file.name} ({(file.size / (1024 * 1024)).toFixed(1)} MB)
            </span>
          )}

          {(exercise.video_storage_path ||
            exercise.video_url ||
            exercise.media_url) && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteVideo()}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-3 text-xs text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deleting ? "جارٍ الحذف..." : "حذف الفيديو فقط"}
            </button>
          )}
        </div>

        {/* Trim & Framing Controls */}
        {previewUrl && (
          <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0E1117] p-4 text-xs">
            <div className="flex items-center justify-between text-[#C8FF00]">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <Scissors className="h-3.5 w-3.5" />
                قص المدة وتحديد المقطع
              </span>
              <span className="font-numeric">
                المدة المختارة: {clippedLength} ثانية
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 flex justify-between text-[11px] text-[#9CA3AF]">
                  <span>بداية المقطع (ث)</span>
                  <span className="font-numeric text-white">{trimStart}s</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, (durationSec || 30) - 1)}
                  step={0.5}
                  value={trimStart}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setTrimStart(val);
                    if (videoRef.current) videoRef.current.currentTime = val;
                  }}
                  className="w-full accent-[#C8FF00]"
                />
              </div>
              <div>
                <label className="mb-1 flex justify-between text-[11px] text-[#9CA3AF]">
                  <span>نهاية المقطع (ث)</span>
                  <span className="font-numeric text-white">
                    {trimEnd || durationSec}s
                  </span>
                </label>
                <input
                  type="range"
                  min={Math.min(trimStart + 1, durationSec || 30)}
                  max={durationSec || 30}
                  step={0.5}
                  value={trimEnd || durationSec || 30}
                  onChange={(e) => setTrimEnd(Number(e.target.value))}
                  className="w-full accent-[#C8FF00]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 border-t border-white/10 pt-3">
              <div>
                <label className="mb-1 flex items-center justify-between text-[11px] text-[#9CA3AF]">
                  <span className="inline-flex items-center gap-1">
                    <ZoomIn className="h-3 w-3" /> تكبير
                  </span>
                  <span className="font-numeric text-white">
                    {zoom.toFixed(1)}x
                  </span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={2.5}
                  step={0.1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-full accent-[#C8FF00]"
                />
              </div>
              <div>
                <label className="mb-1 flex items-center justify-between text-[11px] text-[#9CA3AF]">
                  <span className="inline-flex items-center gap-1">
                    <Move className="h-3 w-3" /> أفقي
                  </span>
                  <span className="font-numeric text-white">{offsetX}%</span>
                </label>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  step={2}
                  value={offsetX}
                  onChange={(e) => setOffsetX(Number(e.target.value))}
                  className="w-full accent-[#C8FF00]"
                />
              </div>
              <div>
                <label className="mb-1 flex items-center justify-between text-[11px] text-[#9CA3AF]">
                  <span>عمودي</span>
                  <span className="font-numeric text-white">{offsetY}%</span>
                </label>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  step={2}
                  value={offsetY}
                  onChange={(e) => setOffsetY(Number(e.target.value))}
                  className="w-full accent-[#C8FF00]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] text-[#9CA3AF]">
                حالة اعتماد الفيديو
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={videoStatus}
                  onChange={(e) => setVideoStatus(e.target.value as VideoStatus)}
                  className="min-h-[38px] flex-1 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
                >
                  <option value="uploaded">{VIDEO_STATUS_LABELS.uploaded}</option>
                  <option value="pending_review">
                    {VIDEO_STATUS_LABELS.pending_review}
                  </option>
                  <option value="approved">{VIDEO_STATUS_LABELS.approved}</option>
                  <option value="inactive">{VIDEO_STATUS_LABELS.inactive}</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    setVideoStatus(
                      videoStatus === "approved" ? "pending_review" : "approved"
                    )
                  }
                  className={`min-h-[38px] cursor-pointer rounded-xl px-3 text-[11px] font-bold ${
                    videoStatus === "approved"
                      ? "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                      : "border border-[#C8FF00]/40 bg-[#C8FF00]/15 text-[#C8FF00]"
                  }`}
                >
                  {videoStatus === "approved"
                    ? "إلغاء الاعتماد"
                    : "اعتماد الفيديو"}
                </button>
              </div>
            </div>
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
            disabled={
              saving ||
              (!file &&
                !exercise.video_storage_path &&
                !exercise.video_url &&
                !exercise.media_url)
            }
            onClick={() => void handleSaveAndUpload()}
            className="flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117] disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <span>موافقة وحفظ الفيديو في Supabase Storage</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}
