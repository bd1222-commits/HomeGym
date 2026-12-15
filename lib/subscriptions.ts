export type ProPlanId = "monthly" | "quarterly" | "yearly";

export interface ProPlanConfig {
  id: ProPlanId;
  nameAr: string;
  priceUsd: number;
  priceLabel: string;
  durationDays: number;
  periodAr: string;
  dailyCostAr: string;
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
    nameAr: "الباقة الشهرية",
    priceUsd: 7.99,
    priceLabel: "$7.99",
    durationDays: 30,
    periodAr: "لمدة 30 يوماً",
    dailyCostAr: "$0.27 / يوم",
  },
  {
    id: "quarterly",
    nameAr: "الباقة ربع السنوية",
    priceUsd: 18.99,
    priceLabel: "$18.99",
    durationDays: 90,
    periodAr: "لمدة 90 يوماً",
    dailyCostAr: "$0.21 / يوم",
    badge: "الأكثر طلباً",
    savings: "وفر ~21%",
    featured: true,
  },
  {
    id: "yearly",
    nameAr: "الباقة السنوية",
    priceUsd: 49.99,
    priceLabel: "$49.99",
    durationDays: 365,
    periodAr: "لمدة 365 يوماً",
    dailyCostAr: "$0.14 / يوم",
    badge: "أفضل قيمة",
    savings: "وفر ~48%",
  },
];

export const PRO_PLAN_MAP: Record<ProPlanId, ProPlanConfig> = {
  monthly: PRO_PLANS[0],
  quarterly: PRO_PLANS[1],
  yearly: PRO_PLANS[2],
};

export function getProPlanById(
  planId: string | null | undefined
): ProPlanConfig | null {
  if (planId === "monthly" || planId === "quarterly" || planId === "yearly") {
    return PRO_PLAN_MAP[planId];
  }
  return null;
}

export const PRO_UNIFIED_BENEFITS: string[] = [
  "فتح جميع أيام وبرامج التمرين الـ 6 (30 يوماً لكل خطة) بدون قيود",
  "خطط متكاملة بمدد 20 و40 و60 دقيقة مع التخصيص الذكي لقيود الركبة والظهر والمعصم",
  "رسائل غير محدودة في جميع غرف مجتمع HomeGym (العامة، العضلات، التخسيس)",
  "تتبع كامل للتقدم والقياسات الخاصة والتحديات الشهرية ونظام XP",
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
