"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  Plus,
  Save,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { LandingPageView } from "@/components/LandingPageView";
import { LandingCmsEditorTab } from "@/components/admin/LandingCmsEditorTab";
import {
  DEFAULT_CMS_CONTENT,
  mergeLandingConfig,
  type CmsContent,
} from "@/lib/cms";
import { createClient } from "@/lib/supabase/client";
import type { AppSetting } from "@/types/database";

interface CmsManagerClientProps {
  initialSettings: AppSetting[];
}

function buildContentFromSettings(rows: AppSetting[], useDraft: boolean): CmsContent {
  const map = new Map<string, unknown>();
  for (const row of rows) {
    const val = useDraft && row.draft_value !== null ? row.draft_value : row.value;
    map.set(row.key, val);
  }

  return {
    heroTitle:
      typeof map.get("hero_title") === "string"
        ? (map.get("hero_title") as string)
        : DEFAULT_CMS_CONTENT.heroTitle,
    heroSubtitle:
      typeof map.get("hero_subtitle") === "string"
        ? (map.get("hero_subtitle") as string)
        : DEFAULT_CMS_CONTENT.heroSubtitle,
    heroImageUrl:
      typeof map.get("hero_image_url") === "string"
        ? (map.get("hero_image_url") as string)
        : "",
    marketingCopy:
      map.get("marketing_copy") && typeof map.get("marketing_copy") === "object"
        ? {
            ...DEFAULT_CMS_CONTENT.marketingCopy,
            ...(map.get("marketing_copy") as Partial<CmsContent["marketingCopy"]>),
          }
        : DEFAULT_CMS_CONTENT.marketingCopy,
    welcomeMessage:
      typeof map.get("welcome_message") === "string"
        ? (map.get("welcome_message") as string)
        : DEFAULT_CMS_CONTENT.welcomeMessage,
    announcementBanner:
      map.get("announcement_banner") &&
      typeof map.get("announcement_banner") === "object"
        ? {
            ...DEFAULT_CMS_CONTENT.announcementBanner,
            ...(map.get("announcement_banner") as Partial<
              CmsContent["announcementBanner"]
            >),
          }
        : DEFAULT_CMS_CONTENT.announcementBanner,
    promoOffers:
      map.get("promo_offers") && typeof map.get("promo_offers") === "object"
        ? {
            ...DEFAULT_CMS_CONTENT.promoOffers,
            ...(map.get("promo_offers") as Partial<CmsContent["promoOffers"]>),
          }
        : DEFAULT_CMS_CONTENT.promoOffers,
    pricingDisplay:
      map.get("pricing_display") && typeof map.get("pricing_display") === "object"
        ? {
            ...DEFAULT_CMS_CONTENT.pricingDisplay,
            ...(map.get("pricing_display") as Partial<CmsContent["pricingDisplay"]>),
          }
        : DEFAULT_CMS_CONTENT.pricingDisplay,
    faqItems: Array.isArray(map.get("faq_items"))
      ? (map.get("faq_items") as Array<{ q: string; a: string }>)
      : DEFAULT_CMS_CONTENT.faqItems,
    termsContent:
      typeof map.get("terms_content") === "string"
        ? (map.get("terms_content") as string)
        : DEFAULT_CMS_CONTENT.termsContent,
    privacyContent:
      typeof map.get("privacy_content") === "string"
        ? (map.get("privacy_content") as string)
        : DEFAULT_CMS_CONTENT.privacyContent,
    landingConfig: mergeLandingConfig(map.get("landing_config")),
  };
}

export function CmsManagerClient({ initialSettings }: CmsManagerClientProps) {
  const [activeTab, setActiveTab] = useState<"landing" | "general">("landing");
  const [hasDrafts, setHasDrafts] = useState(() =>
    initialSettings.some((s) => s.draft_value !== null)
  );
  const [content, setContent] = useState<CmsContent>(() =>
    buildContentFromSettings(initialSettings, true)
  );
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toRows = (): Array<{ key: string; payload: unknown }> => [
    { key: "hero_title", payload: content.heroTitle },
    { key: "hero_subtitle", payload: content.heroSubtitle },
    { key: "hero_image_url", payload: content.heroImageUrl },
    { key: "marketing_copy", payload: content.marketingCopy },
    { key: "welcome_message", payload: content.welcomeMessage },
    { key: "announcement_banner", payload: content.announcementBanner },
    { key: "promo_offers", payload: content.promoOffers },
    { key: "pricing_display", payload: content.pricingDisplay },
    { key: "faq_items", payload: content.faqItems },
    { key: "terms_content", payload: content.termsContent },
    { key: "privacy_content", payload: content.privacyContent },
    { key: "landing_config", payload: content.landingConfig },
  ];

  const handleSaveDraft = async () => {
    setSaving(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const now = new Date().toISOString();
      for (const row of toRows()) {
        const { error } = await supabase.from("app_settings").upsert(
          {
            key: row.key,
            value: row.payload,
            draft_value: row.payload,
            is_published: true,
            updated_at: now,
          },
          { onConflict: "key" }
        );
        if (error) throw error;
      }
      setHasDrafts(true);
      setFeedback("تم حفظ التعديلات كمسودة. يمكنك معاينتها قبل النشر المباشر.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر حفظ المسودة.");
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    setSaving(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const now = new Date().toISOString();
      for (const row of toRows()) {
        const { error } = await supabase.from("app_settings").upsert(
          {
            key: row.key,
            value: row.payload,
            draft_value: null,
            is_published: true,
            updated_at: now,
          },
          { onConflict: "key" }
        );
        if (error) throw error;
      }

      await fetch("/api/admin/cms/revalidate", { method: "POST" });
      await supabase.rpc("admin_write_audit_log", {
        p_action: "publish_cms_content",
        p_entity_type: "app_settings",
        p_entity_id: "global_cms",
        p_old_values: null,
        p_new_values: { hero_title: content.heroTitle },
      });

      setHasDrafts(false);
      setFeedback(
        "تم نشر محتوى المنصة وتحديث الصفحات العامة فوراً دون إعادة نشر التطبيق."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر نشر التغييرات.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            إدارة صفحة الهبوط والمحتوى (CMS)
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            عدّل صور قبل وبعد والنصوص وترتيب الأقسام في صفحة الهبوط، بالإضافة للعروض والأسعار والشروط، مع المعاينة والنشر الفوري.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#1A1F29] px-4 text-xs font-semibold text-white hover:border-[#C8FF00]"
          >
            <Eye className="h-4 w-4" />
            معاينة قبل النشر
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveDraft()}
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 text-xs font-bold text-[#C8FF00]"
          >
            <Save className="h-4 w-4" />
            حفظ كمسودة
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handlePublish()}
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            نشر التغييرات
          </button>
        </div>
      </div>

      {hasDrafts && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          لديك مسودة محفوظة غير منشورة بعد. اضغط «نشر التغييرات» لتطبيقها للمستخدمين.
        </div>
      )}

      {feedback && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Tabs inside CMS: 1) Landing Page Manager 2) General CMS + FAQ */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("landing")}
          className={`min-h-[40px] cursor-pointer rounded-xl px-4 text-xs font-bold transition ${
            activeTab === "landing"
              ? "bg-[#C8FF00] text-[#0E1117]"
              : "border border-white/10 bg-[#1A1F29] text-[#9CA3AF] hover:text-white"
          }`}
        >
          إدارة صفحة الهبوط (الصور والأقسام والنصوص)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("general")}
          className={`min-h-[40px] cursor-pointer rounded-xl px-4 text-xs font-bold transition ${
            activeTab === "general"
              ? "bg-[#C8FF00] text-[#0E1117]"
              : "border border-white/10 bg-[#1A1F29] text-[#9CA3AF] hover:text-white"
          }`}
        >
          الأسئلة الشائعة والإعلانات والأسعار والشروط
        </button>
      </div>

      {activeTab === "landing" && (
        <LandingCmsEditorTab
          content={content}
          onChange={setContent}
          onFeedback={(msg) => {
            setErrorMsg(null);
            setFeedback(msg);
          }}
          onError={(msg) => setErrorMsg(msg || null)}
        />
      )}

      {activeTab === "general" && (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Hero & Marketing */}
        <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h2 className="font-heading flex items-center gap-2 text-base font-bold text-white">
            <FileText className="h-4 w-4 text-[#C8FF00]" />
            الصفحة الرئيسية والترحيب
          </h2>

          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              عنوان الصفحة الرئيسية
            </label>
            <input
              type="text"
              value={content.heroTitle}
              onChange={(e) =>
                setContent((c) => ({ ...c, heroTitle: e.target.value }))
              }
              className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              وصف الصفحة الرئيسية
            </label>
            <textarea
              rows={3}
              value={content.heroSubtitle}
              onChange={(e) =>
                setContent((c) => ({ ...c, heroSubtitle: e.target.value }))
              }
              className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-3 text-xs text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              رابط صورة الواجهة الرئيسية (اختياري)
            </label>
            <input
              type="url"
              dir="ltr"
              value={content.heroImageUrl}
              onChange={(e) =>
                setContent((c) => ({ ...c, heroImageUrl: e.target.value }))
              }
              placeholder="https://..."
              className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              رسالة الترحيب للمستخدمين داخل لوحة اليوم
            </label>
            <input
              type="text"
              value={content.welcomeMessage}
              onChange={(e) =>
                setContent((c) => ({ ...c, welcomeMessage: e.target.value }))
              }
              className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                وصف مسار بناء العضلات
              </label>
              <textarea
                rows={2}
                value={content.marketingCopy.muscle_desc}
                onChange={(e) =>
                  setContent((c) => ({
                    ...c,
                    marketingCopy: {
                      ...c.marketingCopy,
                      muscle_desc: e.target.value,
                    },
                  }))
                }
                className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                وصف مسار التخسيس
              </label>
              <textarea
                rows={2}
                value={content.marketingCopy.fat_loss_desc}
                onChange={(e) =>
                  setContent((c) => ({
                    ...c,
                    marketingCopy: {
                      ...c.marketingCopy,
                      fat_loss_desc: e.target.value,
                    },
                  }))
                }
                className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-2.5 text-xs text-white"
              />
            </div>
          </div>
        </section>

        {/* Announcements, Promos & Pricing Display */}
        <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h2 className="font-heading text-base font-bold text-white">
            الإعلانات والعروض والأسعار المعروضة
          </h2>

          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#0E1117] p-3.5">
            <label className="flex cursor-pointer items-center justify-between text-xs font-bold text-white">
              <span>تفعيل شريط الإعلان الداخلي بالمنصة</span>
              <input
                type="checkbox"
                checked={content.announcementBanner.enabled}
                onChange={(e) =>
                  setContent((c) => ({
                    ...c,
                    announcementBanner: {
                      ...c.announcementBanner,
                      enabled: e.target.checked,
                    },
                  }))
                }
                className="h-4 w-4 accent-[#C8FF00]"
              />
            </label>
            <input
              type="text"
              value={content.announcementBanner.text}
              onChange={(e) =>
                setContent((c) => ({
                  ...c,
                  announcementBanner: {
                    ...c.announcementBanner,
                    text: e.target.value,
                  },
                }))
              }
              placeholder="نص الإعلان العلوي..."
              className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
            />
          </div>

          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#0E1117] p-3.5">
            <label className="flex cursor-pointer items-center justify-between text-xs font-bold text-white">
              <span>تفعيل عرض تسويقي بصفحة الأسعار</span>
              <input
                type="checkbox"
                checked={content.promoOffers.enabled}
                onChange={(e) =>
                  setContent((c) => ({
                    ...c,
                    promoOffers: {
                      ...c.promoOffers,
                      enabled: e.target.checked,
                    },
                  }))
                }
                className="h-4 w-4 accent-[#C8FF00]"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={content.promoOffers.title}
                onChange={(e) =>
                  setContent((c) => ({
                    ...c,
                    promoOffers: { ...c.promoOffers, title: e.target.value },
                  }))
                }
                placeholder="عنوان العرض"
                className="min-h-[38px] rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
              />
              <input
                type="text"
                value={content.promoOffers.discount_text}
                onChange={(e) =>
                  setContent((c) => ({
                    ...c,
                    promoOffers: {
                      ...c.promoOffers,
                      discount_text: e.target.value,
                    },
                  }))
                }
                placeholder="مثال: استخدم كود HOME20"
                className="min-h-[38px] rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3.5">
            <p className="text-xs font-bold text-white">الأسعار المعروضة</p>
            {(["monthly", "quarterly", "yearly"] as const).map((plan) => (
              <div key={plan} className="grid grid-cols-3 gap-2 text-xs">
                <span className="self-center text-[#9CA3AF]">
                  {plan === "monthly"
                    ? "شهري"
                    : plan === "quarterly"
                      ? "ربع سنوي"
                      : "سنوي"}
                </span>
                <input
                  type="text"
                  value={content.pricingDisplay[plan].price}
                  onChange={(e) =>
                    setContent((c) => ({
                      ...c,
                      pricingDisplay: {
                        ...c.pricingDisplay,
                        [plan]: {
                          ...c.pricingDisplay[plan],
                          price: e.target.value,
                        },
                      },
                    }))
                  }
                  className="font-numeric min-h-[36px] rounded-lg border border-white/15 bg-[#1A1F29] px-2 text-white"
                />
                <input
                  type="text"
                  value={content.pricingDisplay[plan].daily}
                  onChange={(e) =>
                    setContent((c) => ({
                      ...c,
                      pricingDisplay: {
                        ...c.pricingDisplay,
                        [plan]: {
                          ...c.pricingDisplay[plan],
                          daily: e.target.value,
                        },
                      },
                    }))
                  }
                  className="font-numeric min-h-[36px] rounded-lg border border-white/15 bg-[#1A1F29] px-2 text-[#9CA3AF]"
                />
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section className="space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-base font-bold text-white">
              الأسئلة الشائعة (FAQ)
            </h2>
            <button
              type="button"
              onClick={() =>
                setContent((c) => ({
                  ...c,
                  faqItems: [...c.faqItems, { q: "", a: "" }],
                }))
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-xs text-[#C8FF00]"
            >
              <Plus className="h-3.5 w-3.5" /> إضافة سؤال
            </button>
          </div>

          {content.faqItems.map((item, idx) => (
            <div
              key={idx}
              className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={item.q}
                  onChange={(e) =>
                    setContent((c) => ({
                      ...c,
                      faqItems: c.faqItems.map((f, i) =>
                        i === idx ? { ...f, q: e.target.value } : f
                      ),
                    }))
                  }
                  placeholder="السؤال..."
                  className="min-h-[36px] flex-1 rounded-lg border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    setContent((c) => ({
                      ...c,
                      faqItems: c.faqItems.filter((_, i) => i !== idx),
                    }))
                  }
                  className="cursor-pointer rounded-lg p-2 text-red-300 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <textarea
                rows={2}
                value={item.a}
                onChange={(e) =>
                  setContent((c) => ({
                    ...c,
                    faqItems: c.faqItems.map((f, i) =>
                      i === idx ? { ...f, a: e.target.value } : f
                    ),
                  }))
                }
                placeholder="الإجابة..."
                className="w-full rounded-lg border border-white/15 bg-[#1A1F29] p-2.5 text-xs text-[#9CA3AF]"
              />
            </div>
          ))}
        </section>

        {/* Terms & Privacy */}
        <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h2 className="font-heading text-base font-bold text-white">
            الشروط والأحكام وسياسة الخصوصية
          </h2>
          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              شروط الاستخدام (`/terms`)
            </label>
            <textarea
              rows={4}
              value={content.termsContent}
              onChange={(e) =>
                setContent((c) => ({ ...c, termsContent: e.target.value }))
              }
              className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-3 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              سياسة الخصوصية (`/privacy`)
            </label>
            <textarea
              rows={4}
              value={content.privacyContent}
              onChange={(e) =>
                setContent((c) => ({ ...c, privacyContent: e.target.value }))
              }
              className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-3 text-xs text-white"
            />
          </div>
        </section>
      </div>
      )}

      {/* Full Live Preview Modal */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/85 p-3 sm:p-6">
          <div className="mx-auto max-w-5xl space-y-4 rounded-3xl border border-white/15 bg-[#0E1117] p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-heading text-base font-bold text-white">
                معاينة صفحة الهبوط قبل النشر
              </h3>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="cursor-pointer rounded-xl border border-white/15 p-2 text-[#9CA3AF] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <LandingPageView cms={content} isPreview />
          </div>
        </div>
      )}
    </div>
  );
}
