import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getProPlanById, type ProPlanId } from "@/lib/subscriptions";

export const SPACEREMIT_PAYMENT_INFO_URL =
  "https://spaceremit.com/api/v2/payment_info/";

export const SPACEREMIT_ALLOWED_LIVE_TAGS = new Set(["A", "B", "D", "E"]);

export interface SpaceremitPaymentData {
  id?: string;
  payment_id?: string;
  original_amount?: number | string;
  amount?: number | string;
  currency?: string;
  status_tag?: string;
  status?: string;
  notes?: string;
  email?: string;
  fullname?: string;
  [key: string]: unknown;
}

export interface SpaceremitPaymentInfoResponse {
  response_status?: string;
  message?: string;
  data?: SpaceremitPaymentData;
  [key: string]: unknown;
}

export interface VerifyPaymentParams {
  paymentId: string;
  expectedUserId?: string | null;
  expectedPlanId?: string | null;
}

export type VerifyPaymentResult =
  | {
      ok: true;
      userId: string;
      planId: ProPlanId;
      proExpiresAt: string;
      statusTag: string;
      amountUsd: number;
    }
  | {
      ok: false;
      status: number;
      error: string;
      alreadyProcessed?: boolean;
    };

export function isSpaceremitStatusTagAccepted(statusTag: string): boolean {
  const normalized = statusTag.trim().toUpperCase();
  if (SPACEREMIT_ALLOWED_LIVE_TAGS.has(normalized)) {
    return true;
  }
  if (normalized === "T" && process.env.SPACEREMIT_TEST_MODE === "true") {
    return true;
  }
  return false;
}

export function parseNotesMetadata(
  notes: unknown
): { userId: string | null; planId: ProPlanId | null } {
  if (typeof notes !== "string" || !notes.trim()) {
    return { userId: null, planId: null };
  }
  const raw = notes.trim();

  // Format: hg:<userId>:<planId>
  if (raw.startsWith("hg:")) {
    const parts = raw.split(":");
    const uid = parts[1]?.trim() || null;
    const plan = getProPlanById(parts[2]?.trim());
    return { userId: uid, planId: plan?.id ?? null };
  }

  // Fallback JSON format
  try {
    const parsed = JSON.parse(raw) as { user_id?: string; plan_id?: string };
    const plan = getProPlanById(parsed.plan_id);
    return {
      userId: typeof parsed.user_id === "string" ? parsed.user_id : null,
      planId: plan?.id ?? null,
    };
  } catch {
    return { userId: null, planId: null };
  }
}

function getServiceAdminClient() {
  const env = getSupabaseEnv();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!env || !serviceRoleKey) {
    return null;
  }
  return createSupabaseAdmin(env.url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function fetchSpaceremitPaymentInfo(
  paymentId: string
): Promise<
  | { ok: true; raw: SpaceremitPaymentInfoResponse; data: SpaceremitPaymentData }
  | { ok: false; status: number; error: string }
> {
  const secretKey = process.env.SPACEREMIT_SECRET_KEY?.trim();
  if (!secretKey) {
    return {
      ok: false,
      status: 503,
      error: "مفتاح SpaceRemit السري (SPACEREMIT_SECRET_KEY) غير مضبوط على الخادم.",
    };
  }

  let response: Response;
  try {
    response = await fetch(SPACEREMIT_PAYMENT_INFO_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        private_key: secretKey,
        payment_id: paymentId,
      }),
      cache: "no-store",
    });
  } catch {
    return {
      ok: false,
      status: 502,
      error: "تعذر الاتصال بخادم SpaceRemit للتحقق من العملية.",
    };
  }

  let raw: SpaceremitPaymentInfoResponse;
  try {
    raw = (await response.json()) as SpaceremitPaymentInfoResponse;
  } catch {
    return {
      ok: false,
      status: 502,
      error: "استجابة غير صالحة من بوابة SpaceRemit.",
    };
  }

  const responseStatus = String(raw.response_status ?? "").toLowerCase();
  if (!response.ok || (responseStatus && responseStatus !== "success")) {
    return {
      ok: false,
      status: 422,
      error:
        (typeof raw.message === "string" && raw.message) ||
        "تعذر التحقق من عملية الدفع لدى SpaceRemit.",
    };
  }

  const data = (raw.data ?? raw) as SpaceremitPaymentData;
  return { ok: true, raw, data };
}

export async function verifyAndActivateSpaceremitPayment({
  paymentId,
  expectedUserId,
  expectedPlanId,
}: VerifyPaymentParams): Promise<VerifyPaymentResult> {
  const cleanPaymentId = paymentId.trim();
  if (!cleanPaymentId || cleanPaymentId.length > 160) {
    return {
      ok: false,
      status: 400,
      error: "معرف عملية الدفع (payment_id) غير صالح.",
    };
  }

  const adminClient = getServiceAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      status: 503,
      error:
        "إعدادات الخادم غير مكتملة لتفعيل الاشتراك (SUPABASE_SERVICE_ROLE_KEY مفقود).",
    };
  }

  // 1. Prevent reuse of payment_id
  const { data: existingPayment } = await adminClient
    .from("payments")
    .select("id, user_id, payment_id, transaction_id, status")
    .or(`payment_id.eq.${cleanPaymentId},transaction_id.eq.${cleanPaymentId}`)
    .maybeSingle();

  if (existingPayment) {
    return {
      ok: false,
      status: 409,
      alreadyProcessed: true,
      error: "تم استخدام معرف الدفع هذا مسبقاً ولا يمكن إعادة تفعيله.",
    };
  }

  // 2. Verify with SpaceRemit API v2
  const infoRes = await fetchSpaceremitPaymentInfo(cleanPaymentId);
  if (!infoRes.ok) {
    return {
      ok: false,
      status: infoRes.status,
      error: infoRes.error,
    };
  }

  const { raw, data } = infoRes;
  const statusTag = String(data.status_tag ?? "").trim().toUpperCase();
  if (!statusTag || !isSpaceremitStatusTagAccepted(statusTag)) {
    return {
      ok: false,
      status: 422,
      error: `لم تكتمل حالة الدفع بعد (status_tag: ${statusTag || "غير معروف"}).`,
    };
  }

  // 3. Resolve user_id and plan_id safely
  const notesMeta = parseNotesMetadata(data.notes);
  if (
    expectedUserId &&
    notesMeta.userId &&
    notesMeta.userId !== expectedUserId
  ) {
    return {
      ok: false,
      status: 403,
      error: "معرف الدفع لا يطابق حساب المستخدم الحالي.",
    };
  }

  const resolvedUserId = expectedUserId || notesMeta.userId;
  if (!resolvedUserId) {
    return {
      ok: false,
      status: 400,
      error: "تعذر تحديد المستخدم المرتبط بعملية الدفع.",
    };
  }

  const requestedPlan = getProPlanById(expectedPlanId);
  const notesPlan = notesMeta.planId ? getProPlanById(notesMeta.planId) : null;
  if (requestedPlan && notesPlan && requestedPlan.id !== notesPlan.id) {
    return {
      ok: false,
      status: 400,
      error: "الباقة المطلوبة لا تطابق تفاصيل عملية الدفع.",
    };
  }

  const plan = requestedPlan ?? notesPlan;
  if (!plan) {
    return {
      ok: false,
      status: 400,
      error: "الباقة المحددة غير صالحة.",
    };
  }

  // 4. Verify paid amount and currency match the plan strictly
  const paidCurrency = String(data.currency ?? "USD").trim().toUpperCase();
  const paidAmountRaw = data.original_amount ?? data.amount;
  const paidAmount = Number(paidAmountRaw);

  if (paidCurrency !== "USD") {
    return {
      ok: false,
      status: 422,
      error: `عملة الدفع غير مطابقة (${paidCurrency}). المطلوب USD.`,
    };
  }

  if (!Number.isFinite(paidAmount) || Math.abs(paidAmount - plan.priceUsd) > 0.02) {
    return {
      ok: false,
      status: 422,
      error: `المبلغ المدفوع (${paidAmountRaw ?? "0"}) لا يطابق سعر الباقة ($${plan.priceUsd.toFixed(2)}).`,
    };
  }

  // 5. Fetch current profile to compute pro_expires_at accurately
  const { data: profileRow, error: profileErr } = await adminClient
    .from("profiles")
    .select("id, is_pro, pro_expires_at")
    .eq("id", resolvedUserId)
    .maybeSingle();

  if (profileErr || !profileRow) {
    return {
      ok: false,
      status: 404,
      error: "تعذر العثور على ملف المستخدم لتفعيل الاشتراك.",
    };
  }

  const now = new Date();
  const existingExpiry = profileRow.pro_expires_at
    ? new Date(profileRow.pro_expires_at)
    : null;

  const baseDate =
    profileRow.is_pro &&
    existingExpiry &&
    !Number.isNaN(existingExpiry.getTime()) &&
    existingExpiry.getTime() > now.getTime()
      ? existingExpiry
      : now;

  const newExpiresAt = new Date(
    baseDate.getTime() + plan.durationDays * 24 * 60 * 60 * 1000
  ).toISOString();

  // 6. Insert payment row first (unique constraint on payment_id guards against race replays)
  const { data: insertedPayment, error: paymentInsertErr } = await adminClient
    .from("payments")
    .insert({
      user_id: resolvedUserId,
      payment_id: cleanPaymentId,
      transaction_id: cleanPaymentId,
      plan_id: plan.id,
      amount: plan.priceUsd,
      amount_usd: plan.priceUsd,
      currency: "USD",
      status: "succeeded",
      status_tag: statusTag,
      payment_method: "spaceremit",
      payment_provider: "spaceremit",
      raw_response: raw,
      metadata: {
        plan_id: plan.id,
        duration_days: plan.durationDays,
        status_tag: statusTag,
        gateway: "spaceremit_v2",
      },
    })
    .select("id")
    .single();

  if (paymentInsertErr) {
    if (paymentInsertErr.code === "23505") {
      return {
        ok: false,
        status: 409,
        alreadyProcessed: true,
        error: "تم استخدام معرف الدفع هذا مسبقاً.",
      };
    }
    return {
      ok: false,
      status: 500,
      error: "تعذر حفظ سجل الدفع في قاعدة البيانات.",
    };
  }

  // 7. Expire old active subscriptions & create active subscription record
  await adminClient
    .from("subscriptions")
    .update({ status: "expired", updated_at: now.toISOString() })
    .eq("user_id", resolvedUserId)
    .eq("status", "active");

  const { data: subRow } = await adminClient
    .from("subscriptions")
    .insert({
      user_id: resolvedUserId,
      plan_type: plan.id,
      status: "active",
      started_at: now.toISOString(),
      expires_at: newExpiresAt,
      auto_renew: false,
      payment_provider: "spaceremit",
      external_subscription_id: cleanPaymentId,
      grant_type: "paid",
      notes: `SpaceRemit (${statusTag}) - ${plan.id}`,
    })
    .select("id")
    .single();

  if (subRow?.id && insertedPayment?.id) {
    await adminClient
      .from("payments")
      .update({ subscription_id: subRow.id })
      .eq("id", insertedPayment.id);

    await adminClient.from("subscription_history").insert({
      subscription_id: subRow.id,
      user_id: resolvedUserId,
      action: "spaceremit_activate",
      previous_status: profileRow.is_pro ? "active" : null,
      new_status: "active",
      previous_expires_at: profileRow.pro_expires_at ?? null,
      new_expires_at: newExpiresAt,
      reason: `دفع عبر SpaceRemit (${cleanPaymentId})`,
    });
  }

  // 8. Explicitly update profiles (is_pro, pro_expires_at, pro_plan)
  const { error: profileUpdateErr } = await adminClient
    .from("profiles")
    .update({
      is_pro: true,
      pro_expires_at: newExpiresAt,
      pro_plan: plan.id,
    })
    .eq("id", resolvedUserId);

  if (profileUpdateErr) {
    return {
      ok: false,
      status: 500,
      error: "تم تسجيل الدفع ولكن تعذر تحديث حالة الاشتراك في الملف الشخصي.",
    };
  }

  await adminClient.from("analytics_events").insert({
    event_name: "pro_subscribed",
    user_id: resolvedUserId,
    metadata: {
      source: "spaceremit",
      plan_id: plan.id,
      amount_usd: plan.priceUsd,
      status_tag: statusTag,
    },
  });

  return {
    ok: true,
    userId: resolvedUserId,
    planId: plan.id,
    proExpiresAt: newExpiresAt,
    statusTag,
    amountUsd: plan.priceUsd,
  };
}
