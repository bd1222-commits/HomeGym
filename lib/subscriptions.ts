export type ProPlanId = "monthly" | "quarterly" | "yearly";

export interface ProPlanConfig {
  id: ProPlanId;
  nameAr: string;
  priceUsd: number;
  priceLabel: string;
  durationDays: number;
  periodAr: string;
  billingCycleLabelAr: string;
  monthlyEquivalentAr: string;
  dailyCostAr: string;
  gumroadUrl: string;
  gumroadPermalink: string;
  badge?: string;
  savings?: string;
  featured?: boolean;
}

export const FREE_TRIAL_HOURS = 24;
export const FREE_TRIAL_MS = FREE_TRIAL_HOURS * 60 * 60 * 1000;
export const FREE_MESSAGES_LIMIT = 5;

export const PRO_PLANS: ProPlanConfig[] = [
  {
    id: "monthly",
    nameAr: "الشهري",
    priceUsd: 7.99,
    priceLabel: "$7.99",
    durationDays: 30,
    periodAr: "لمدة 30 يوماً",
    billingCycleLabelAr: "$7.99 / شهر",
    monthlyEquivalentAr: "باقة مرنة لمدة 30 يوماً",
    dailyCostAr: "$0.27 / يوم",
    gumroadUrl: "https://abdd1.gumroad.com/l/homegym-monthly",
    gumroadPermalink: "homegym-monthly",
  },
  {
    id: "quarterly",
    nameAr: "الربع سنوي",
    priceUsd: 18.99,
    priceLabel: "$18.99",
    durationDays: 90,
    periodAr: "لمدة 90 يوماً",
    billingCycleLabelAr: "$18.99 / 3 أشهر",
    monthlyEquivalentAr: "السعر يعادل $6.33/شهر",
    dailyCostAr: "$0.21 / يوم",
    gumroadUrl: "https://abdd1.gumroad.com/l/homegym-quarterly",
    gumroadPermalink: "homegym-quarterly",
    badge: "الأكثر طلباً • وفّر 21%",
    savings: "وفّر 21%",
  },
  {
    id: "yearly",
    nameAr: "السنوي",
    priceUsd: 49.99,
    priceLabel: "$49.99",
    durationDays: 365,
    periodAr: "لمدة 365 يوماً",
    billingCycleLabelAr: "$49.99 / سنة",
    monthlyEquivalentAr: "السعر يعادل $4.16/شهر",
    dailyCostAr: "$0.14 / يوم",
    gumroadUrl: "https://abdd1.gumroad.com/l/homegym-yearly",
    gumroadPermalink: "homegym-yearly",
    badge: "أفضل قيمة • وفّر 48%",
    savings: "وفّر 48%",
    featured: true,
  },
];

export const PRO_PLAN_MAP: Record<ProPlanId, ProPlanConfig> = {
  monthly: PRO_PLANS[0],
  quarterly: PRO_PLANS[1],
  yearly: PRO_PLANS[2],
};

export const PRO_PLAN_RANK: Record<ProPlanId, number> = {
  monthly: 1,
  quarterly: 2,
  yearly: 3,
};

export const GUMROAD_MANAGE_SUBSCRIPTION_URL = "https://app.gumroad.com/library";

export function inferActiveProPlanId(
  access: SubscriptionAccessState | null | undefined
): ProPlanId | null {
  if (!access?.hasActivePro) return null;
  const exact = getProPlanById(access.proPlan);
  if (exact) return exact.id;
  if (access.proExpiresAt === null || access.proDaysRemaining === null) {
    return "yearly";
  }
  if (access.proDaysRemaining > 120) return "yearly";
  if (access.proDaysRemaining > 45) return "quarterly";
  return "monthly";
}

export function getProPlanById(
  planId: string | null | undefined
): ProPlanConfig | null {
  if (planId === "monthly" || planId === "quarterly" || planId === "yearly") {
    return PRO_PLAN_MAP[planId];
  }
  return null;
}

export function buildGumroadCheckoutUrl(
  planId: ProPlanId,
  user?: { id?: string | null; email?: string | null }
): string {
  const plan = PRO_PLAN_MAP[planId];
  const params: string[] = ["wanted=true"];
  const cleanEmail = user?.email?.trim();
  const cleanUserId = user?.id?.trim();

  if (cleanEmail) {
    params.push(`email=${encodeURIComponent(cleanEmail)}`);
  }
  if (cleanUserId) {
    params.push(`user_id=${encodeURIComponent(cleanUserId)}`);
  }

  return `${plan.gumroadUrl}?${params.join("&")}`;
}

export const PRO_UNIFIED_BENEFITS: string[] = [
  "جميع خطط التخسيس والجسم بالكامل (20 / 40 / 60 دقيقة)",
  "76 تمريناً منزلياً بدون معدات مع بدائل ذكية للمفاصل",
  "دردشة ومجتمع غير محدود في جميع الغرف",
  "تتبع التقدم والسلسلة اليومية ونظام XP والتحديات",
];

export type SubscriptionAccessStatus =
  | "pro_active"
  | "trial_active"
  | "pro_expired"
  | "trial_expired";

export interface ProfileAccessInput {
  is_pro?: boolean | null;
  pro_expires_at?: string | null;
  pro_plan?: string | null;
  trial_started_at?: string | null;
  created_at?: string | null;
  free_messages_used?: number | null;
}

export interface SubscriptionAccessState {
  status: SubscriptionAccessStatus;
  hasActivePro: boolean;
  isTrialActive: boolean;
  isLocked: boolean;
  proDaysRemaining: number | null;
  proExpiresAt: string | null;
  proPlan: string | null;
  trialStartedAt: string;
  trialEndsAt: string;
  trialHoursRemaining: number;
  trialMinutesRemaining: number;
  freeMessagesUsed: number;
  freeMessagesRemaining: number;
}

export function getSubscriptionAccessState(
  profile: ProfileAccessInput | null | undefined,
  nowMs: number = Date.now()
): SubscriptionAccessState {
  const proExpiresAt = profile?.pro_expires_at ?? null;
  const expiresMs = proExpiresAt ? new Date(proExpiresAt).getTime() : null;
  const hasValidExpiry = expiresMs === null || (!Number.isNaN(expiresMs) && expiresMs > nowMs);
  const hasActivePro = Boolean(profile?.is_pro) && hasValidExpiry;

  const proDaysRemaining =
    hasActivePro && expiresMs !== null
      ? Math.max(0, Math.ceil((expiresMs - nowMs) / (24 * 60 * 60 * 1000)))
      : null;

  const trialStartIso =
    profile?.trial_started_at ??
    profile?.created_at ??
    new Date(nowMs).toISOString();
  const trialStartMsRaw = new Date(trialStartIso).getTime();
  const trialStartMs = Number.isNaN(trialStartMsRaw) ? nowMs : trialStartMsRaw;
  const trialEndMs = trialStartMs + FREE_TRIAL_MS;

  const isTrialActive = !hasActivePro && nowMs < trialEndMs;
  const remainingTrialMs = Math.max(0, trialEndMs - nowMs);
  const trialHoursRemaining = isTrialActive
    ? Math.max(1, Math.ceil(remainingTrialMs / (60 * 60 * 1000)))
    : 0;
  const trialMinutesRemaining = isTrialActive
    ? Math.max(1, Math.ceil(remainingTrialMs / (60 * 1000)))
    : 0;

  const freeMessagesUsed = Math.max(0, Number(profile?.free_messages_used ?? 0));
  const freeMessagesRemaining = hasActivePro
    ? Number.POSITIVE_INFINITY
    : Math.max(0, FREE_MESSAGES_LIMIT - freeMessagesUsed);

  let status: SubscriptionAccessStatus;
  if (hasActivePro) {
    status = "pro_active";
  } else if (isTrialActive) {
    status = "trial_active";
  } else if (proExpiresAt) {
    status = "pro_expired";
  } else {
    status = "trial_expired";
  }

  return {
    status,
    hasActivePro,
    isTrialActive,
    isLocked: !hasActivePro && !isTrialActive,
    proDaysRemaining,
    proExpiresAt,
    proPlan: profile?.pro_plan ?? null,
    trialStartedAt: new Date(trialStartMs).toISOString(),
    trialEndsAt: new Date(trialEndMs).toISOString(),
    trialHoursRemaining,
    trialMinutesRemaining,
    freeMessagesUsed,
    freeMessagesRemaining,
  };
}

export function canAccessWorkoutDay(
  access: SubscriptionAccessState,
  dayNumber: number
): boolean {
  if (access.hasActivePro) return true;
  return access.isTrialActive && dayNumber === 1;
}

export function formatArabicDaysRemaining(days: number): string {
  if (days <= 0) return "أقل من يوم";
  if (days === 1) return "يوم واحد";
  if (days === 2) return "يومان";
  if (days >= 3 && days <= 10) return `${days} أيام`;
  return `${days} يوماً`;
}

export function formatArabicHoursRemaining(hours: number): string {
  if (hours <= 0) return "أقل من ساعة";
  if (hours === 1) return "ساعة واحدة";
  if (hours === 2) return "ساعتان";
  if (hours >= 3 && hours <= 10) return `${hours} ساعات`;
  return `${hours} ساعة`;
}
