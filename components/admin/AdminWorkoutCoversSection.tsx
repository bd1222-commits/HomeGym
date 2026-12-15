"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Image as ImageIcon,
  Link2,
  Loader2,
  RotateCcw,
  Upload,
} from "lucide-react";
import { LANDING_MEDIA_BUCKET } from "@/lib/cms-types";
import { createClient } from "@/lib/supabase/client";
import {
  normalizeSafeImageUrl,
  WORKOUT_COVER_APP_SETTING_KEY,
  WORKOUT_COVER_SPECS,
  type WorkoutCoverKey,
  type WorkoutCoverOverrides,
} from "@/lib/training/covers";

interface AdminWorkoutCoversSectionProps {
  initialOverrides: WorkoutCoverOverrides;
}

const ACCEPTED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function AdminWorkoutCoversSection({
  initialOverrides,
}: AdminWorkoutCoversSectionProps) {
  const router = useRouter();
  const [overrides, setOverrides] =
    useState<WorkoutCoverOverrides>(initialOverrides);
  const [urlDrafts, setUrlDrafts] = useState<Partial<Record<WorkoutCoverKey, string>>>(
    () => ({ ...initialOverrides })
  );
  const [editingUrlKey, setEditingUrlKey] = useState<WorkoutCoverKey | null>(
    null
  );
  const [savingKey, setSavingKey] = useState<WorkoutCoverKey | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const persistOverrides = async (
    nextOverrides: WorkoutCoverOverrides,
    changedSpec: (typeof WORKOUT_COVER_SPECS)[number],
    nextResolvedUrl: string,
    actionLabel: string
  ) => {
    const supabase = createClient();
    const now = new Date().toISOString();

    const { error: upsertErr } = await supabase.from("app_settings").upsert(
      {
        key: WORKOUT_COVER_APP_SETTING_KEY,
        value: nextOverrides,
        draft_value: null,
        is_published: true,
        updated_at: now,
      },
      { onConflict: "key" }
    );

    if (upsertErr) throw upsertErr;

    // Best-effort sync with matching programs.thumbnail_url
    await supabase
      .from("programs")
      .update({ thumbnail_url: nextResolvedUrl, updated_at: now })
      .eq("track", changedSpec.track)
      .eq("level", changedSpec.level);

    await fetch("/api/admin/cms/revalidate", { method: "POST" }).catch(
      () => undefined
    );

    await supabase.rpc("admin_write_audit_log", {
      p_action: "update_workout_cover",
      p_entity_type: "app_settings",
      p_entity_id: changedSpec.key,
      p_old_values: null,
      p_new_values: { url: nextResolvedUrl, action: actionLabel },
    });

    setOverrides(nextOverrides);
    router.refresh();
  };

  const handleUploadFile = async (
    spec: (typeof WORKOUT_COVER_SPECS)[number],
    file: File
  ) => {
    setErrorMsg(null);
    setFeedback(null);

    if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
      setErrorMsg("يُسمح بصور JPG أو PNG أو WebP فقط.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("الحد الأقصى لحجم صورة الغلاف 5 ميجابايت.");
      return;
    }

    setSavingKey(spec.key);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const storagePath = `workout-covers/${spec.key}-${Date.now()}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from(LANDING_MEDIA_BUCKET)
        .upload(storagePath, file, {
          contentType: file.type,
          upsert: true,
        });

      if (uploadErr) throw uploadErr;

      const { data: publicData } = supabase.storage
        .from(LANDING_MEDIA_BUCKET)
        .getPublicUrl(storagePath);

      const publicUrl = publicData.publicUrl;
      const nextOverrides: WorkoutCoverOverrides = {
        ...overrides,
        [spec.key]: publicUrl,
      };

      await persistOverrides(nextOverrides, spec, publicUrl, "upload");
      setUrlDrafts((prev) => ({ ...prev, [spec.key]: publicUrl }));
      setEditingUrlKey(null);
      setFeedback(`تم تحديث غلاف «${spec.titleAr}» وحفظه بنجاح.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر رفع صورة الغلاف."
      );
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveUrl = async (spec: (typeof WORKOUT_COVER_SPECS)[number]) => {
    setErrorMsg(null);
    setFeedback(null);

    const raw = urlDrafts[spec.key] ?? "";
    const safeUrl = normalizeSafeImageUrl(raw);
    if (!safeUrl) {
      setErrorMsg(
        "أدخل رابط صورة صالحاً يبدأ بـ https:// أو مساراً محلياً يبدأ بـ /"
      );
      return;
    }

    setSavingKey(spec.key);
    try {
      const nextOverrides: WorkoutCoverOverrides = {
        ...overrides,
        [spec.key]: safeUrl,
      };
      await persistOverrides(nextOverrides, spec, safeUrl, "url");
      setEditingUrlKey(null);
      setFeedback(`تم حفظ رابط غلاف «${spec.titleAr}» بنجاح.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر حفظ رابط صورة الغلاف."
      );
    } finally {
      setSavingKey(null);
    }
  };

  const handleRestoreDefault = async (
    spec: (typeof WORKOUT_COVER_SPECS)[number]
  ) => {
    setErrorMsg(null);
    setFeedback(null);
    setSavingKey(spec.key);
    try {
      const nextOverrides: WorkoutCoverOverrides = { ...overrides };
      delete nextOverrides[spec.key];

      await persistOverrides(
        nextOverrides,
        spec,
        spec.defaultImageUrl,
        "restore_default"
      );
      setUrlDrafts((prev) => {
        const copy = { ...prev };
        delete copy[spec.key];
        return copy;
      });
      setEditingUrlKey(null);
      setFeedback(`تمت استعادة الصورة الافتراضية لـ «${spec.titleAr}».`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر استعادة الغلاف الافتراضي."
      );
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-[#161B22] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#C8FF00]/15 text-[#C8FF00]">
            <ImageIcon className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-heading text-base font-extrabold text-white">
              إدارة صور أغلفة التمارين
            </h2>
            <p className="text-xs text-[#9CA3AF]">
              تحكم ببطاقات الأغلفة الـ 6 (التخسيس / الجسم بالكامل) مع حفظ مباشر
              في Supabase ورجوع تلقائي للصور الافتراضية.
            </p>
          </div>
        </div>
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {WORKOUT_COVER_SPECS.map((spec) => {
          const customUrl = overrides[spec.key];
          const displayUrl = customUrl || spec.defaultImageUrl;
          const isCustom = Boolean(customUrl);
          const isBusy = savingKey === spec.key;
          const isUrlEditorOpen = editingUrlKey === spec.key;

          return (
            <article
              key={spec.key}
              className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0E1117]"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#1A1F29]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={displayUrl}
                  alt={spec.titleAr}
                  onError={(e) => {
                    const img = e.currentTarget;
                    if (!img.dataset.fallbackApplied) {
                      img.dataset.fallbackApplied = "1";
                      img.src = spec.defaultImageUrl;
                    }
                  }}
                  className="h-full w-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0E1117] via-transparent to-transparent" />
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                  <span
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                      isCustom
                        ? "bg-[#C8FF00] text-[#0E1117]"
                        : "bg-[#0E1117]/85 text-[#9CA3AF]"
                    }`}
                  >
                    {isCustom ? "صورة مخصصة" : "افتراضية"}
                  </span>
                </div>
                <div className="absolute bottom-2.5 right-3 left-3 flex items-end justify-between gap-2">
                  <div>
                    <p className="font-heading text-sm font-extrabold text-white">
                      {spec.titleAr}
                    </p>
                    <p className="font-numeric text-[11px] font-semibold text-[#C8FF00]">
                      {spec.durationMinutes} دقيقة
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#C8FF00] px-3 text-xs font-bold text-[#0E1117] transition hover:brightness-95">
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>تغيير الصورة</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={isBusy}
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) void handleUploadFile(spec, file);
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      setEditingUrlKey(isUrlEditorOpen ? null : spec.key)
                    }
                    className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/15 bg-[#161B22] px-2.5 text-xs font-semibold text-white hover:border-[#C8FF00]/50 disabled:opacity-50"
                    title="إدخال رابط صورة مباشرة"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>رابط</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || !isCustom}
                    onClick={() => void handleRestoreDefault(spec)}
                    className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/15 bg-[#161B22] px-2.5 text-xs font-semibold text-[#9CA3AF] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    title="استعادة الافتراضي"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>استعادة الافتراضي</span>
                  </button>
                </div>

                {isUrlEditorOpen && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="url"
                      dir="ltr"
                      value={urlDrafts[spec.key] ?? ""}
                      onChange={(e) =>
                        setUrlDrafts((prev) => ({
                          ...prev,
                          [spec.key]: e.target.value,
                        }))
                      }
                      placeholder="https://... أو /images/workouts/..."
                      className="min-h-[36px] min-w-0 flex-1 rounded-xl border border-white/15 bg-[#161B22] px-2.5 text-[11px] text-white"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSaveUrl(spec)}
                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl bg-[#C8FF00] px-3 text-[11px] font-bold text-[#0E1117] disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>حفظ</span>
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
