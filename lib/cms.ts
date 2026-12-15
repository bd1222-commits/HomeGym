import { unstable_cache } from "next/cache";
import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import {
  DEFAULT_CMS_CONTENT,
  DEFAULT_LANDING_CONFIG,
  type CmsContent,
  type LandingPageConfig,
} from "@/lib/cms-types";
import { getSupabaseEnv } from "@/lib/supabase/env";
import {
  mergeWorkoutCoverOverrides,
  WORKOUT_COVER_APP_SETTING_KEY,
} from "@/lib/training/covers";

export {
  DEFAULT_CMS_CONTENT,
  DEFAULT_LANDING_CONFIG,
  LANDING_MEDIA_BUCKET,
  type CmsContent,
  type LandingPageConfig,
  type LandingSectionConfig,
  type LandingSectionId,
  type LandingTransformationCase,
} from "@/lib/cms-types";

export function mergeLandingConfig(raw: unknown): LandingPageConfig {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_LANDING_CONFIG;
  }
  const obj = raw as Partial<LandingPageConfig>;

  // Preserve default sections & add any missing section IDs safely
  const rawSections = Array.isArray(obj.sections) ? obj.sections : [];
  const validIds = new Set(DEFAULT_LANDING_CONFIG.sections.map((s) => s.id));
  const mergedSections = rawSections.filter(
    (s) => s && typeof s === "object" && validIds.has(s.id)
  );
  for (const defSec of DEFAULT_LANDING_CONFIG.sections) {
    if (!mergedSections.some((s) => s.id === defSec.id)) {
      mergedSections.push(defSec);
    }
  }

  return {
    sections: mergedSections,
    hero: { ...DEFAULT_LANDING_CONFIG.hero, ...(obj.hero ?? {}) },
    beforeAfter: {
      ...DEFAULT_LANDING_CONFIG.beforeAfter,
      ...(obj.beforeAfter ?? {}),
      cases: Array.isArray(obj.beforeAfter?.cases)
        ? obj.beforeAfter.cases
        : DEFAULT_LANDING_CONFIG.beforeAfter.cases,
    },
    howItWorks: {
      ...DEFAULT_LANDING_CONFIG.howItWorks,
      ...(obj.howItWorks ?? {}),
      steps:
        Array.isArray(obj.howItWorks?.steps) && obj.howItWorks.steps.length > 0
          ? obj.howItWorks.steps
          : DEFAULT_LANDING_CONFIG.howItWorks.steps,
    },
    goals: {
      ...DEFAULT_LANDING_CONFIG.goals,
      ...(obj.goals ?? {}),
      muscleBullets: Array.isArray(obj.goals?.muscleBullets)
        ? obj.goals.muscleBullets
        : DEFAULT_LANDING_CONFIG.goals.muscleBullets,
      fatLossBullets: Array.isArray(obj.goals?.fatLossBullets)
        ? obj.goals.fatLossBullets
        : DEFAULT_LANDING_CONFIG.goals.fatLossBullets,
    },
    features: {
      ...DEFAULT_LANDING_CONFIG.features,
      ...(obj.features ?? {}),
      items:
        Array.isArray(obj.features?.items) && obj.features.items.length > 0
          ? obj.features.items
          : DEFAULT_LANDING_CONFIG.features.items,
    },
    workoutPreview: {
      ...DEFAULT_LANDING_CONFIG.workoutPreview,
      ...(obj.workoutPreview ?? {}),
    },
    faq: {
      ...DEFAULT_LANDING_CONFIG.faq,
      ...(obj.faq ?? {}),
    },
    finalCta: {
      ...DEFAULT_LANDING_CONFIG.finalCta,
      ...(obj.finalCta ?? {}),
    },
  };
}

function mergeCmsRows(
  rows: Array<{ key: string; value: unknown }>
): CmsContent {
  const map = new Map<string, unknown>();
  for (const row of rows) {
    map.set(row.key, row.value);
  }

  const landingConfig = mergeLandingConfig(map.get("landing_config"));

  const heroTitle =
    typeof map.get("hero_title") === "string" &&
    (map.get("hero_title") as string).trim()
      ? (map.get("hero_title") as string)
      : landingConfig.hero.title;

  const heroSubtitle =
    typeof map.get("hero_subtitle") === "string" &&
    (map.get("hero_subtitle") as string).trim()
      ? (map.get("hero_subtitle") as string)
      : landingConfig.hero.subtitle;

  return {
    heroTitle,
    heroSubtitle,
    heroImageUrl:
      typeof map.get("hero_image_url") === "string"
        ? (map.get("hero_image_url") as string)
        : DEFAULT_CMS_CONTENT.heroImageUrl,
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
    faqItems:
      Array.isArray(map.get("faq_items")) &&
      (map.get("faq_items") as unknown[]).length > 0
        ? (map.get("faq_items") as Array<{ q: string; a: string }>)
        : DEFAULT_CMS_CONTENT.faqItems,
    termsContent:
      typeof map.get("terms_content") === "string" &&
      (map.get("terms_content") as string).trim()
        ? (map.get("terms_content") as string)
        : DEFAULT_CMS_CONTENT.termsContent,
    privacyContent:
      typeof map.get("privacy_content") === "string" &&
      (map.get("privacy_content") as string).trim()
        ? (map.get("privacy_content") as string)
        : DEFAULT_CMS_CONTENT.privacyContent,
    landingConfig,
    workoutCovers: mergeWorkoutCoverOverrides(
      map.get(WORKOUT_COVER_APP_SETTING_KEY)
    ),
  };
}

export const getPublishedCmsSettings = unstable_cache(
  async (): Promise<CmsContent> => {
    const env = getSupabaseEnv();
    if (!env) return DEFAULT_CMS_CONTENT;

    try {
      const sb = createSupabaseJsClient(env.url, env.anonKey);
      const { data, error } = await sb
        .from("app_settings")
        .select("key, value")
        .eq("is_published", true);

      if (error || !data) return DEFAULT_CMS_CONTENT;
      return mergeCmsRows(data as Array<{ key: string; value: unknown }>);
    } catch {
      return DEFAULT_CMS_CONTENT;
    }
  },
  ["homegym-cms-settings"],
  { revalidate: 60, tags: ["cms-settings"] }
);
