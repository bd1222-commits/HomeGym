"use client";

import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  LANDING_MEDIA_BUCKET,
  type CmsContent,
  type LandingTransformationCase,
} from "@/lib/cms-types";
import { createClient } from "@/lib/supabase/client";

interface LandingCmsEditorTabProps {
  content: CmsContent;
  onChange: React.Dispatch<React.SetStateAction<CmsContent>>;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

const VALID_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function LandingCmsEditorTab({
  content,
  onChange,
  onFeedback,
  onError,
}: LandingCmsEditorTabProps) {
  const lc = content.landingConfig;

  // Per-case staged image file before confirming upload (preview before save)
  const [pendingFiles, setPendingFiles] = useState<
    Record<string, { file: File; previewUrl: string }>
  >({});
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  // Add new transformation case form state
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCategory, setNewCategory] = useState<"fat_loss" | "muscle">(
    "fat_loss"
  );
  const [newFile, setNewFile] = useState<File | null>(null);
  const [newPreviewUrl, setNewPreviewUrl] = useState<string | null>(null);
  const [addingCase, setAddingCase] = useState(false);

  // Staged logo replacement preview
  const [logoPending, setLogoPending] = useState<{
    file: File;
    previewUrl: string;
  } | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => {
    return () => {
      Object.values(pendingFiles).forEach((p) => URL.revokeObjectURL(p.previewUrl));
      if (newPreviewUrl) URL.revokeObjectURL(newPreviewUrl);
      if (logoPending) URL.revokeObjectURL(logoPending.previewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateLanding = (
    updater: (prev: CmsContent["landingConfig"]) => CmsContent["landingConfig"]
  ) => {
    onChange((prev) => {
      const nextLc = updater(prev.landingConfig);
      return {
        ...prev,
        heroTitle: nextLc.hero.title,
        heroSubtitle: nextLc.hero.subtitle,
        marketingCopy: {
          ...prev.marketingCopy,
          muscle_title: nextLc.goals.muscleTitle,
          muscle_desc: nextLc.goals.muscleDesc,
          fat_loss_title: nextLc.goals.fatLossTitle,
          fat_loss_desc: nextLc.goals.fatLossDesc,
        },
        landingConfig: nextLc,
      };
    });
  };

  const validateImageFile = (file: File): string | null => {
    if (!VALID_IMAGE_TYPES.includes(file.type)) {
      return "يُسمح بصور JPG أو PNG أو WebP فقط.";
    }
    if (file.size > 5 * 1024 * 1024) {
      return "الحد الأقصى لحجم الصورة 5 ميجابايت.";
    }
    return null;
  };

  const handleStageCaseImage = (caseId: string, file: File) => {
    const err = validateImageFile(file);
    if (err) {
      onError(err);
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setPendingFiles((prev) => {
      if (prev[caseId]) URL.revokeObjectURL(prev[caseId].previewUrl);
      return { ...prev, [caseId]: { file, previewUrl } };
    });
  };

  const handleConfirmUploadCaseImage = async (
    targetCase: LandingTransformationCase
  ) => {
    const staged = pendingFiles[targetCase.id];
    if (!staged) return;
    setUploadingId(targetCase.id);
    onError("");
    try {
      const supabase = createClient();
      const ext =
        staged.file.type === "image/png"
          ? "png"
          : staged.file.type === "image/webp"
            ? "webp"
            : "jpg";
      const storagePath = `transformations/${targetCase.id}-${Date.now()}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from(LANDING_MEDIA_BUCKET)
        .upload(storagePath, staged.file, {
          contentType: staged.file.type,
          upsert: true,
        });
      if (uploadErr) throw uploadErr;

      if (targetCase.storage_path) {
        await supabase.storage
          .from(LANDING_MEDIA_BUCKET)
          .remove([targetCase.storage_path]);
      }

      const { data: pub } = supabase.storage
        .from(LANDING_MEDIA_BUCKET)
        .getPublicUrl(storagePath);

      updateLanding((prev) => ({
        ...prev,
        beforeAfter: {
          ...prev.beforeAfter,
          cases: prev.beforeAfter.cases.map((c) =>
            c.id === targetCase.id
              ? {
                  ...c,
                  image_url: pub.publicUrl,
                  storage_path: storagePath,
                }
              : c
          ),
        },
      }));

      URL.revokeObjectURL(staged.previewUrl);
      setPendingFiles((prev) => {
        const next = { ...prev };
        delete next[targetCase.id];
        return next;
      });
      onFeedback(
        "تم رفع الصورة إلى Supabase Storage. اضغط «نشر التغييرات» لتحديث صفحة الهبوط."
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "تعذّر رفع الصورة.");
    } finally {
      setUploadingId(null);
    }
  };

  const handleAddNewCase = async () => {
    if (!newTitle.trim()) {
      onError("أدخل عنوان حالة التحول قبل الإضافة.");
      return;
    }
    if (!newFile) {
      onError("اختر صورة المقارنة أولاً.");
      return;
    }
    setAddingCase(true);
    onError("");
    try {
      const supabase = createClient();
      const caseId = `case-${Date.now()}`;
      const ext =
        newFile.type === "image/png"
          ? "png"
          : newFile.type === "image/webp"
            ? "webp"
            : "jpg";
      const storagePath = `transformations/${caseId}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from(LANDING_MEDIA_BUCKET)
        .upload(storagePath, newFile, {
          contentType: newFile.type,
          upsert: true,
        });
      if (uploadErr) throw uploadErr;

      const { data: pub } = supabase.storage
        .from(LANDING_MEDIA_BUCKET)
        .getPublicUrl(storagePath);

      const newEntry: LandingTransformationCase = {
        id: caseId,
        title: newTitle.trim(),
        description: newDesc.trim() || "مقارنة توضيحية للتحول البدني.",
        category: newCategory,
        image_url: pub.publicUrl,
        storage_path: storagePath,
        active: true,
        order_index: lc.beforeAfter.cases.length + 1,
      };

      updateLanding((prev) => ({
        ...prev,
        beforeAfter: {
          ...prev.beforeAfter,
          cases: [...prev.beforeAfter.cases, newEntry],
        },
      }));

      setNewTitle("");
      setNewDesc("");
      setNewFile(null);
      if (newPreviewUrl) URL.revokeObjectURL(newPreviewUrl);
      setNewPreviewUrl(null);
      onFeedback(
        "تمت إضافة الحالة ورفع صورتها بنجاح. لا تنسَ ضغط «نشر التغييرات»."
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "تعذّرت إضافة الحالة.");
    } finally {
      setAddingCase(false);
    }
  };

  const handleDeleteCase = async (target: LandingTransformationCase) => {
    if (target.storage_path) {
      const supabase = createClient();
      await supabase.storage
        .from(LANDING_MEDIA_BUCKET)
        .remove([target.storage_path]);
    }
    updateLanding((prev) => ({
      ...prev,
      beforeAfter: {
        ...prev.beforeAfter,
        cases: prev.beforeAfter.cases
          .filter((c) => c.id !== target.id)
          .map((c, idx) => ({ ...c, order_index: idx + 1 })),
      },
    }));
    onFeedback("تم حذف حالة التحول.");
  };

  const handleMoveCase = (idx: number, dir: -1 | 1) => {
    const sorted = [...lc.beforeAfter.cases].sort(
      (a, b) => a.order_index - b.order_index
    );
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]];
    const reindexed = sorted.map((c, i) => ({ ...c, order_index: i + 1 }));
    updateLanding((prev) => ({
      ...prev,
      beforeAfter: { ...prev.beforeAfter, cases: reindexed },
    }));
  };

  const handleUploadHeroLogo = async () => {
    if (!logoPending) return;
    setUploadingLogo(true);
    try {
      const supabase = createClient();
      const ext =
        logoPending.file.type === "image/png"
          ? "png"
          : logoPending.file.type === "image/webp"
            ? "webp"
            : "jpg";
      const storagePath = `brand/hero-logo-${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from(LANDING_MEDIA_BUCKET)
        .upload(storagePath, logoPending.file, {
          contentType: logoPending.file.type,
          upsert: true,
        });
      if (error) throw error;
      const { data: pub } = supabase.storage
        .from(LANDING_MEDIA_BUCKET)
        .getPublicUrl(storagePath);

      updateLanding((prev) => ({
        ...prev,
        hero: { ...prev.hero, logoImagePath: pub.publicUrl },
      }));
      URL.revokeObjectURL(logoPending.previewUrl);
      setLogoPending(null);
      onFeedback("تم تحديث صورة شعار الهيرو. اضغط «نشر التغييرات» لتفعيلها.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "تعذّر رفع الشعار.");
    } finally {
      setUploadingLogo(false);
    }
  };

  const sortedCases = [...lc.beforeAfter.cases].sort(
    (a, b) => a.order_index - b.order_index
  );

  return (
    <div className="space-y-6">
      {/* 1. Section Visibility & Order */}
      <section className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
        <div>
          <h2 className="font-heading text-base font-bold text-white">
            1. ترتيب وإظهار أقسام صفحة الهبوط
          </h2>
          <p className="mt-0.5 text-xs text-[#9CA3AF]">
            أعد ترتيب ظهور الأقسام أو أخفِ أي قسم مؤقتاً قبل المعاينة والنشر.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {lc.sections.map((sec, idx) => (
            <div
              key={sec.id}
              className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0E1117] px-3.5 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2">
                <span className="font-numeric flex h-6 w-6 items-center justify-center rounded-lg bg-[#1A1F29] text-[11px] font-bold text-[#C8FF00]">
                  {idx + 1}
                </span>
                <span className="font-semibold text-white">{sec.label}</span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => {
                    const next = [...lc.sections];
                    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                    updateLanding((p) => ({ ...p, sections: next }));
                  }}
                  className="cursor-pointer rounded-lg border border-white/10 p-1.5 text-white disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === lc.sections.length - 1}
                  onClick={() => {
                    const next = [...lc.sections];
                    [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                    updateLanding((p) => ({ ...p, sections: next }));
                  }}
                  className="cursor-pointer rounded-lg border border-white/10 p-1.5 text-white disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateLanding((p) => ({
                      ...p,
                      sections: p.sections.map((s) =>
                        s.id === sec.id ? { ...s, visible: !s.visible } : s
                      ),
                    }))
                  }
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    sec.visible
                      ? "bg-[#C8FF00]/15 text-[#C8FF00]"
                      : "bg-white/5 text-[#9CA3AF]"
                  }`}
                >
                  {sec.visible ? (
                    <>
                      <Eye className="h-3 w-3" /> ظاهر
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3 w-3" /> مخفي
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Before & After Transformation Cases Manager */}
      <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading flex items-center gap-2 text-base font-bold text-white">
              <Sparkles className="h-4 w-4 text-[#C8FF00]" />
              2. إدارة صور وحالات قبل وبعد (Supabase Storage)
            </h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              أضف حالات تحول جديدة، ارفع الصور مع معاينتها قبل الحفظ، استبدل أو اخفِ أي حالة أو أعد ترتيبها.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              عنوان قسم قبل وبعد
            </label>
            <input
              type="text"
              value={lc.beforeAfter.title}
              onChange={(e) =>
                updateLanding((p) => ({
                  ...p,
                  beforeAfter: { ...p.beforeAfter, title: e.target.value },
                }))
              }
              className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              الوصف أسفل العنوان
            </label>
            <input
              type="text"
              value={lc.beforeAfter.subtitle}
              onChange={(e) =>
                updateLanding((p) => ({
                  ...p,
                  beforeAfter: { ...p.beforeAfter, subtitle: e.target.value },
                }))
              }
              className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              إخلاء المسؤولية أسفل الصور
            </label>
            <input
              type="text"
              value={lc.beforeAfter.disclaimer}
              onChange={(e) =>
                updateLanding((p) => ({
                  ...p,
                  beforeAfter: { ...p.beforeAfter, disclaimer: e.target.value },
                }))
              }
              className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>
        </div>

        {/* Existing Cases */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {sortedCases.map((item, idx) => {
            const staged = pendingFiles[item.id];
            const previewSrc = staged?.previewUrl || item.image_url;

            return (
              <article
                key={item.id}
                className="flex flex-col justify-between space-y-3 rounded-2xl border border-white/10 bg-[#0E1117] p-3.5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-numeric rounded-lg bg-[#1A1F29] px-2.5 py-1 font-bold text-[#C8FF00]">
                      ترتيب #{idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveCase(idx, -1)}
                        className="cursor-pointer rounded-lg border border-white/10 p-1 text-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === sortedCases.length - 1}
                        onClick={() => handleMoveCase(idx, 1)}
                        className="cursor-pointer rounded-lg border border-white/10 p-1 text-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateLanding((p) => ({
                            ...p,
                            beforeAfter: {
                              ...p.beforeAfter,
                              cases: p.beforeAfter.cases.map((c) =>
                                c.id === item.id
                                  ? { ...c, active: !c.active }
                                  : c
                              ),
                            },
                          }))
                        }
                        className={`cursor-pointer rounded-lg px-2 py-1 text-[10px] font-bold ${
                          item.active
                            ? "bg-[#C8FF00]/15 text-[#C8FF00]"
                            : "bg-white/5 text-[#9CA3AF]"
                        }`}
                      >
                        {item.active ? "مفعّلة" : "مخفية"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCase(item)}
                        className="cursor-pointer rounded-lg p-1 text-red-300 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Photo Preview Box */}
                  <div className="overflow-hidden rounded-xl border border-white/10 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewSrc}
                      alt={item.title}
                      className="aspect-video w-full object-contain"
                    />
                  </div>

                  {/* Image Picker & Upload */}
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex min-h-[34px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-[11px] font-semibold text-white hover:border-[#C8FF00]">
                      <Upload className="h-3.5 w-3.5 text-[#C8FF00]" />
                      <span>استبدال الصورة</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleStageCaseImage(item.id, f);
                        }}
                      />
                    </label>
                    {staged && (
                      <button
                        type="button"
                        disabled={uploadingId === item.id}
                        onClick={() => void handleConfirmUploadCaseImage(item)}
                        className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl bg-[#C8FF00] px-3 text-[11px] font-bold text-[#0E1117]"
                      >
                        {uploadingId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        رفع واعتماد
                      </button>
                    )}
                  </div>

                  <div className="space-y-2 text-xs">
                    <select
                      value={item.category}
                      onChange={(e) =>
                        updateLanding((p) => ({
                          ...p,
                          beforeAfter: {
                            ...p.beforeAfter,
                            cases: p.beforeAfter.cases.map((c) =>
                              c.id === item.id
                                ? {
                                    ...c,
                                    category: e.target.value as
                                      | "fat_loss"
                                      | "muscle",
                                  }
                                : c
                            ),
                          },
                        }))
                      }
                      className="min-h-[36px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-2.5 text-white"
                    >
                      <option value="fat_loss">خسارة الوزن</option>
                      <option value="muscle">بناء العضلات</option>
                    </select>

                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) =>
                        updateLanding((p) => ({
                          ...p,
                          beforeAfter: {
                            ...p.beforeAfter,
                            cases: p.beforeAfter.cases.map((c) =>
                              c.id === item.id
                                ? { ...c, title: e.target.value }
                                : c
                            ),
                          },
                        }))
                      }
                      placeholder="عنوان الحالة..."
                      className="min-h-[36px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-2.5 text-white"
                    />

                    <textarea
                      rows={2}
                      value={item.description}
                      onChange={(e) =>
                        updateLanding((p) => ({
                          ...p,
                          beforeAfter: {
                            ...p.beforeAfter,
                            cases: p.beforeAfter.cases.map((c) =>
                              c.id === item.id
                                ? { ...c, description: e.target.value }
                                : c
                            ),
                          },
                        }))
                      }
                      placeholder="وصف الحالة..."
                      className="w-full rounded-xl border border-white/15 bg-[#1A1F29] p-2 text-[11px] text-[#9CA3AF]"
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Add New Case Box */}
        <div className="space-y-3 rounded-2xl border border-dashed border-[#C8FF00]/40 bg-[#0E1117]/80 p-4">
          <p className="flex items-center gap-1.5 text-xs font-bold text-[#C8FF00]">
            <ImagePlus className="h-4 w-4" />
            إضافة حالة قبل وبعد جديدة
          </p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="space-y-2 md:col-span-4">
              {newPreviewUrl ? (
                <div className="overflow-hidden rounded-xl border border-white/10 bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={newPreviewUrl}
                    alt="معاينة الصورة"
                    className="aspect-video w-full object-contain"
                  />
                </div>
              ) : null}
              <label className="flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white">
                <Upload className="h-4 w-4 text-[#C8FF00]" />
                <span>{newFile ? newFile.name : "اختيار صورة مقارنة"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const err = validateImageFile(f);
                    if (err) {
                      onError(err);
                      return;
                    }
                    if (newPreviewUrl) URL.revokeObjectURL(newPreviewUrl);
                    setNewFile(f);
                    setNewPreviewUrl(URL.createObjectURL(f));
                  }}
                />
              </label>
            </div>
            <div className="space-y-2 md:col-span-8">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="عنوان الحالة الجديدة..."
                  className="min-h-[38px] rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
                />
                <select
                  value={newCategory}
                  onChange={(e) =>
                    setNewCategory(e.target.value as "fat_loss" | "muscle")
                  }
                  className="min-h-[38px] rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
                >
                  <option value="fat_loss">خسارة الوزن</option>
                  <option value="muscle">بناء العضلات</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="وصف مختصر للحالة..."
                className="w-full rounded-xl border border-white/15 bg-[#1A1F29] p-2.5 text-xs text-white"
              />
              <button
                type="button"
                disabled={addingCase}
                onClick={() => void handleAddNewCase()}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
              >
                {addingCase ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>رفع الصورة وإضافة الحالة</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Hero + How It Works + Goals + Features + Preview + FAQ + Final CTA Texts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Hero Texts + Logo */}
        <section className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h2 className="font-heading text-base font-bold text-white">
            3. نصوص القسم الرئيسي (Hero) والشعار
          </h2>

          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0E1117] p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoPending?.previewUrl || lc.hero.logoImagePath}
              alt="Hero Logo"
              className="h-14 w-14 rounded-xl object-contain"
            />
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-[11px] text-white">
                <Upload className="h-3.5 w-3.5 text-[#C8FF00]" />
                <span>تغيير صورة الهيرو</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const err = validateImageFile(f);
                    if (err) {
                      onError(err);
                      return;
                    }
                    if (logoPending) URL.revokeObjectURL(logoPending.previewUrl);
                    setLogoPending({
                      file: f,
                      previewUrl: URL.createObjectURL(f),
                    });
                  }}
                />
              </label>
              {logoPending && (
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => void handleUploadHeroLogo()}
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl bg-[#C8FF00] px-3 text-[11px] font-bold text-[#0E1117]"
                >
                  {uploadingLogo ? "جارٍ الرفع..." : "اعتماد الصورة"}
                </button>
              )}
            </div>
          </div>

          <input
            type="text"
            value={lc.hero.badge}
            onChange={(e) =>
              updateLanding((p) => ({
                ...p,
                hero: { ...p.hero, badge: e.target.value },
              }))
            }
            placeholder="شارة الترحيب العلوية"
            className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
          />
          <input
            type="text"
            value={lc.hero.title}
            onChange={(e) =>
              updateLanding((p) => ({
                ...p,
                hero: { ...p.hero, title: e.target.value },
              }))
            }
            placeholder="العنوان الرئيسي"
            className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
          />
          <textarea
            rows={2}
            value={lc.hero.subtitle}
            onChange={(e) =>
              updateLanding((p) => ({
                ...p,
                hero: { ...p.hero, subtitle: e.target.value },
              }))
            }
            placeholder="الوصف أسفل العنوان"
            className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-xs text-white"
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                نص زر الاختبار (ثابت /onboarding)
              </label>
              <input
                type="text"
                value={lc.hero.primaryCtaText}
                onChange={(e) =>
                  updateLanding((p) => ({
                    ...p,
                    hero: { ...p.hero, primaryCtaText: e.target.value },
                  }))
                }
                className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                نص زر تسجيل الدخول (ثابت /auth)
              </label>
              <input
                type="text"
                value={lc.hero.secondaryCtaText}
                onChange={(e) =>
                  updateLanding((p) => ({
                    ...p,
                    hero: { ...p.hero, secondaryCtaText: e.target.value },
                  }))
                }
                className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h2 className="font-heading text-base font-bold text-white">
            4. نصوص قسم كيف تعمل المنصة؟
          </h2>
          <input
            type="text"
            value={lc.howItWorks.title}
            onChange={(e) =>
              updateLanding((p) => ({
                ...p,
                howItWorks: { ...p.howItWorks, title: e.target.value },
              }))
            }
            className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
          />
          <input
            type="text"
            value={lc.howItWorks.subtitle}
            onChange={(e) =>
              updateLanding((p) => ({
                ...p,
                howItWorks: { ...p.howItWorks, subtitle: e.target.value },
              }))
            }
            className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-[#9CA3AF]"
          />
          <div className="space-y-2">
            {lc.howItWorks.steps.map((st, idx) => (
              <div
                key={idx}
                className="space-y-1.5 rounded-2xl border border-white/10 bg-[#0E1117] p-2.5 text-xs"
              >
                <input
                  type="text"
                  value={st.title}
                  onChange={(e) =>
                    updateLanding((p) => ({
                      ...p,
                      howItWorks: {
                        ...p.howItWorks,
                        steps: p.howItWorks.steps.map((s, i) =>
                          i === idx ? { ...s, title: e.target.value } : s
                        ),
                      },
                    }))
                  }
                  className="min-h-[34px] w-full rounded-lg border border-white/10 bg-[#1A1F29] px-2.5 text-white"
                />
                <textarea
                  rows={2}
                  value={st.description}
                  onChange={(e) =>
                    updateLanding((p) => ({
                      ...p,
                      howItWorks: {
                        ...p.howItWorks,
                        steps: p.howItWorks.steps.map((s, i) =>
                          i === idx ? { ...s, description: e.target.value } : s
                        ),
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#1A1F29] p-2 text-[11px] text-[#9CA3AF]"
                />
              </div>
            ))}
          </div>
        </section>

        {/* Training Goals */}
        <section className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h2 className="font-heading text-base font-bold text-white">
            5. نصوص قسم أهداف التدريب
          </h2>
          <input
            type="text"
            value={lc.goals.title}
            onChange={(e) =>
              updateLanding((p) => ({
                ...p,
                goals: { ...p.goals, title: e.target.value },
              }))
            }
            className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3">
              <p className="font-bold text-[#C8FF00]">هدف بناء العضلات</p>
              <input
                type="text"
                value={lc.goals.muscleTitle}
                onChange={(e) =>
                  updateLanding((p) => ({
                    ...p,
                    goals: { ...p.goals, muscleTitle: e.target.value },
                  }))
                }
                className="min-h-[34px] w-full rounded-lg border border-white/10 bg-[#1A1F29] px-2.5 text-white"
              />
              <textarea
                rows={2}
                value={lc.goals.muscleDesc}
                onChange={(e) =>
                  updateLanding((p) => ({
                    ...p,
                    goals: { ...p.goals, muscleDesc: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-white/10 bg-[#1A1F29] p-2 text-[11px] text-[#9CA3AF]"
              />
            </div>
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3">
              <p className="font-bold text-[#FF6B00]">هدف خسارة الوزن</p>
              <input
                type="text"
                value={lc.goals.fatLossTitle}
                onChange={(e) =>
                  updateLanding((p) => ({
                    ...p,
                    goals: { ...p.goals, fatLossTitle: e.target.value },
                  }))
                }
                className="min-h-[34px] w-full rounded-lg border border-white/10 bg-[#1A1F29] px-2.5 text-white"
              />
              <textarea
                rows={2}
                value={lc.goals.fatLossDesc}
                onChange={(e) =>
                  updateLanding((p) => ({
                    ...p,
                    goals: { ...p.goals, fatLossDesc: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-white/10 bg-[#1A1F29] p-2 text-[11px] text-[#9CA3AF]"
              />
            </div>
          </div>
        </section>

        {/* Workout Preview & Final CTA */}
        <section className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h2 className="font-heading text-base font-bold text-white">
            6. قسم المعاينة والدعوة النهائية
          </h2>
          <input
            type="text"
            value={lc.workoutPreview.title}
            onChange={(e) =>
              updateLanding((p) => ({
                ...p,
                workoutPreview: { ...p.workoutPreview, title: e.target.value },
              }))
            }
            placeholder="عنوان معاينة التدريب"
            className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
          />
          <input
            type="text"
            value={lc.workoutPreview.subtitle}
            onChange={(e) =>
              updateLanding((p) => ({
                ...p,
                workoutPreview: { ...p.workoutPreview, subtitle: e.target.value },
              }))
            }
            placeholder="وصف معاينة التدريب"
            className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-[#9CA3AF]"
          />

          <div className="border-t border-white/10 pt-3 space-y-2">
            <p className="text-xs font-bold text-[#C8FF00]">
              الدعوة النهائية للتسجيل (Final CTA)
            </p>
            <input
              type="text"
              value={lc.finalCta.title}
              onChange={(e) =>
                updateLanding((p) => ({
                  ...p,
                  finalCta: { ...p.finalCta, title: e.target.value },
                }))
              }
              className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
            <textarea
              rows={2}
              value={lc.finalCta.subtitle}
              onChange={(e) =>
                updateLanding((p) => ({
                  ...p,
                  finalCta: { ...p.finalCta, subtitle: e.target.value },
                }))
              }
              className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-xs text-[#9CA3AF]"
            />
            <input
              type="text"
              value={lc.finalCta.buttonText}
              onChange={(e) =>
                updateLanding((p) => ({
                  ...p,
                  finalCta: { ...p.finalCta, buttonText: e.target.value },
                }))
              }
              placeholder="نص الزر (يربط تلقائياً بـ /onboarding)"
              className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>
        </section>

        {/* Platform Features Cards */}
        <section className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-base font-bold text-white">
              7. بطاقات مميزات المنصة
            </h2>
            <button
              type="button"
              onClick={() =>
                updateLanding((p) => ({
                  ...p,
                  features: {
                    ...p.features,
                    items: [
                      ...p.features.items,
                      { title: "ميزة جديدة", description: "وصف الميزة..." },
                    ],
                  },
                }))
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-white/15 px-3 py-1.5 text-xs text-[#C8FF00]"
            >
              <Plus className="h-3.5 w-3.5" /> إضافة بطاقة ميزة
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={lc.features.title}
              onChange={(e) =>
                updateLanding((p) => ({
                  ...p,
                  features: { ...p.features, title: e.target.value },
                }))
              }
              className="min-h-[38px] rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
            <input
              type="text"
              value={lc.features.subtitle}
              onChange={(e) =>
                updateLanding((p) => ({
                  ...p,
                  features: { ...p.features, subtitle: e.target.value },
                }))
              }
              className="min-h-[38px] rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-[#9CA3AF]"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {lc.features.items.map((feat, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs"
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={feat.title}
                    onChange={(e) =>
                      updateLanding((p) => ({
                        ...p,
                        features: {
                          ...p.features,
                          items: p.features.items.map((f, i) =>
                            i === idx ? { ...f, title: e.target.value } : f
                          ),
                        },
                      }))
                    }
                    className="min-h-[34px] flex-1 rounded-lg border border-white/10 bg-[#1A1F29] px-2.5 text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateLanding((p) => ({
                        ...p,
                        features: {
                          ...p.features,
                          items: p.features.items.filter((_, i) => i !== idx),
                        },
                      }))
                    }
                    className="cursor-pointer rounded-lg p-1.5 text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={feat.description}
                  onChange={(e) =>
                    updateLanding((p) => ({
                      ...p,
                      features: {
                        ...p.features,
                        items: p.features.items.map((f, i) =>
                          i === idx ? { ...f, description: e.target.value } : f
                        ),
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#1A1F29] p-2 text-[11px] text-[#9CA3AF]"
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
