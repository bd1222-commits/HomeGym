import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";
import {
  PRO_PLAN_MAP,
  type ProPlanConfig,
  type ProPlanId,
} from "@/lib/subscriptions";

type FlatPayload = Record<string, unknown>;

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

async function parseGumroadPayload(request: Request): Promise<FlatPayload> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  if (contentType.includes("application/json")) {
    try {
      const json = (await request.json()) as unknown;
      if (json && typeof json === "object" && !Array.isArray(json)) {
        return json as FlatPayload;
      }
    } catch {
      return {};
    }
  }

  if (contentType.includes("multipart/form-data")) {
    try {
      const formData = await request.formData();
      const obj: FlatPayload = {};
      formData.forEach((value, key) => {
        if (typeof value === "string") {
          obj[key] = value;
        }
      });
      return obj;
    } catch {
      return {};
    }
  }

  try {
    const rawText = await request.text();
    if (!rawText.trim()) return {};
    if (rawText.trim().startsWith("{")) {
      const parsed = JSON.parse(rawText) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as FlatPayload;
      }
    }
    const params = new URLSearchParams(rawText);
    const obj: FlatPayload = {};
    params.forEach((value, key) => {
      obj[key] = value;
    });
    return obj;
  } catch {
    return {};
  }
}

function readStringField(payload: FlatPayload, ...keys: string[]): string | null {
  for (const key of keys) {
    const val = payload[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
  }
  return null;
}

function isTruthyFlag(val: unknown): boolean {
  if (val === true || val === 1) return true;
  if (typeof val === "string") {
    const normalized = val.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes";
  }
  return false;
}

function extractUserIdFromPayload(payload: FlatPayload): string | null {
  const direct = readStringField(
    payload,
    "url_params[user_id]",
    "url_params.user_id",
    "user_id",
    "custom_fields[user_id]"
  );
  if (direct) return direct;

  const urlParamsRaw = payload.url_params;
  if (urlParamsRaw && typeof urlParamsRaw === "object" && !Array.isArray(urlParamsRaw)) {
    const uid = (urlParamsRaw as Record<string, unknown>).user_id;
    if (typeof uid === "string" && uid.trim()) return uid.trim();
  }
  if (typeof urlParamsRaw === "string" && urlParamsRaw.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(urlParamsRaw) as Record<string, unknown>;
      if (typeof parsed.user_id === "string" && parsed.user_id.trim()) {
        return parsed.user_id.trim();
      }
    } catch {
      // Ignore malformed url_params JSON
    }
  }
  return null;
}

function resolvePlanFromPayload(payload: FlatPayload): ProPlanConfig {
  const candidates = [
    readStringField(payload, "product_permalink"),
    readStringField(payload, "permalink"),
    readStringField(payload, "short_product_id"),
    readStringField(payload, "recurrence"),
    readStringField(payload, "product_name"),
    readStringField(payload, "variants"),
  ]
    .filter((v): v is string => Boolean(v))
    .join(" ")
    .toLowerCase();

  let matchedId: ProPlanId = "monthly";

  if (candidates.includes("homegym-yearly") || candidates.includes("yearly")) {
    matchedId = "yearly";
  } else if (
    candidates.includes("homegym-quarterly") ||
    candidates.includes("quarterly")
  ) {
    matchedId = "quarterly";
  } else if (
    candidates.includes("homegym-monthly") ||
    candidates.includes("monthly")
  ) {
    matchedId = "monthly";
  } else {
    const priceCents = Number(payload.price ?? payload.price_cents ?? 0);
    if (priceCents >= 4000) matchedId = "yearly";
    else if (priceCents >= 1500) matchedId = "quarterly";
  }

  return PRO_PLAN_MAP[matchedId];
}

async function verifySaleWithGumroadApi(
  saleId: string,
  accessToken: string
): Promise<
  | { ok: true; sale: FlatPayload }
  | { ok: false; status: number; error: string }
> {
  try {
    const res = await fetch(
      `https://api.gumroad.com/v2/sales/${encodeURIComponent(saleId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        cache: "no-store",
      }
    );

    const json = (await res.json()) as {
      success?: boolean;
      sale?: FlatPayload;
      message?: string;
    };

    if (!res.ok || json.success === false || !json.sale) {
      return {
        ok: false,
        status: res.status === 404 ? 404 : 400,
        error: json.message || "تعذر التحقق من صحة عملية الشراء عبر Gumroad API.",
      };
    }

    return { ok: true, sale: json.sale };
  } catch {
    return {
      ok: false,
      status: 502,
      error: "تعذر الاتصال بخادم Gumroad للتحقق من العملية.",
    };
  }
}

async function findUserIdByEmail(
  adminClient: NonNullable<ReturnType<typeof getServiceAdminClient>>,
  email: string
): Promise<string | null> {
  const target = email.trim().toLowerCase();
  if (!target) return null;

  let page = 1;
  const perPage = 1000;
  for (let i = 0; i < 10; i++) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error || !data?.users?.length) break;

    const match = data.users.find(
      (u) => (u.email ?? "").trim().toLowerCase() === target
    );
    if (match) return match.id;

    if (data.users.length < perPage) break;
    page += 1;
  }

  return null;
}

export async function GET() {
  return NextResponse.json({ ok: true }, { status: 200 });
}

export async function POST(request: Request) {
  const expectedSecret = process.env.GUMROAD_WEBHOOK_SECRET?.trim();
  if (expectedSecret) {
    const requestSecret = new URL(request.url).searchParams
      .get("secret")
      ?.trim();
    if (!requestSecret || requestSecret !== expectedSecret) {
      return NextResponse.json(
        { ok: false, error: "Unauthorized webhook secret." },
        { status: 401 }
      );
    }
  }

  const rawPayload = await parseGumroadPayload(request);
  if (Object.keys(rawPayload).length === 0) {
    return NextResponse.json({ ok: true, ignored: "empty_payload" }, { status: 200 });
  }

  if (isTruthyFlag(rawPayload.test)) {
    return NextResponse.json(
      { ok: true, received: "test_ping" },
      { status: 200 }
    );
  }

  const adminClient = getServiceAdminClient();
  if (!adminClient) {
    return NextResponse.json(
      { ok: false, error: "Missing SUPABASE_SERVICE_ROLE_KEY." },
      { status: 500 }
    );
  }

  let payload: FlatPayload = { ...rawPayload };
  const initialSaleId = readStringField(payload, "sale_id", "id");
  const accessToken = process.env.GUMROAD_ACCESS_TOKEN?.trim();

  if (accessToken && initialSaleId) {
    const verified = await verifySaleWithGumroadApi(initialSaleId, accessToken);
    if (!verified.ok) {
      return NextResponse.json(
        { ok: false, error: verified.error },
        { status: verified.status }
      );
    }
    payload = { ...rawPayload, ...verified.sale };
  }

  const saleId = readStringField(payload, "sale_id", "id");
  const buyerEmail = readStringField(
    payload,
    "email",
    "purchaser_email",
    "purchase_email"
  );
  const resourceName = (
    readStringField(payload, "resource_name") ?? "sale"
  ).toLowerCase();

  const paramUserId = extractUserIdFromPayload(payload);
  let resolvedUserId: string | null = null;

  if (paramUserId) {
    const { data: profById } = await adminClient
      .from("profiles")
      .select("id")
      .eq("id", paramUserId)
      .maybeSingle();
    if (profById?.id) {
      resolvedUserId = profById.id;
    }
  }

  if (!resolvedUserId && buyerEmail) {
    const matchedAuthId = await findUserIdByEmail(adminClient, buyerEmail);
    if (matchedAuthId) {
      resolvedUserId = matchedAuthId;
    }
  }

  if (!resolvedUserId) {
    console.warn("[gumroad/webhook] User not found for Gumroad webhook event", {
      buyerEmail,
      paramUserId,
      resourceName,
      saleId,
    });
    return NextResponse.json(
      { ok: true, ignored: "user_not_found" },
      { status: 200 }
    );
  }

  const isRevokeEvent =
    resourceName === "subscription_ended" ||
    resourceName === "refund" ||
    resourceName === "dispute" ||
    isTruthyFlag(payload.refunded) ||
    isTruthyFlag(payload.disputed) ||
    isTruthyFlag(payload.chargebacked) ||
    Boolean(readStringField(payload, "subscription_ended_at"));

  // 1. Handle subscription end, refund, or dispute -> revoke Pro immediately
  if (isRevokeEvent) {
    const nowIso = new Date().toISOString();
    const { error: revokeErr } = await adminClient
      .from("profiles")
      .update({
        is_pro: false,
        pro_expires_at: nowIso,
      })
      .eq("id", resolvedUserId);

    if (revokeErr) {
      return NextResponse.json(
        { ok: false, error: revokeErr.message },
        { status: 500 }
      );
    }

    if (saleId) {
      await adminClient
        .from("payments")
        .update({
          status: "refunded",
          status_tag: resourceName,
        })
        .eq("payment_id", saleId);
    }

    return NextResponse.json({
      ok: true,
      action: "revoked",
      user_id: resolvedUserId,
      event: resourceName,
    });
  }

  // 2. Handle auto-renewal cancellation -> keep is_pro = true until paid pro_expires_at ends
  const isCancellationOnly =
    resourceName === "cancellation" ||
    (Boolean(readStringField(payload, "subscription_cancelled_at")) &&
      resourceName === "subscription_updated") ||
    (isTruthyFlag(payload.cancelled) && resourceName !== "sale");

  if (isCancellationOnly) {
    return NextResponse.json({
      ok: true,
      action: "cancellation_noted",
      user_id: resolvedUserId,
      event: resourceName,
    });
  }

  // 3. Handle new purchase / renewal / restart
  const plan = resolvePlanFromPayload(payload);

  if (saleId) {
    const { data: existingPayment } = await adminClient
      .from("payments")
      .select("id")
      .eq("payment_id", saleId)
      .maybeSingle();

    if (existingPayment) {
      return NextResponse.json(
        { ok: true, already_processed: true, sale_id: saleId },
        { status: 200 }
      );
    }
  }

  const { data: profileRow, error: profileErr } = await adminClient
    .from("profiles")
    .select("id, is_pro, pro_expires_at")
    .eq("id", resolvedUserId)
    .maybeSingle();

  if (profileErr || !profileRow) {
    return NextResponse.json(
      { ok: false, error: "Profile not found for user." },
      { status: 404 }
    );
  }

  const nowMs = Date.now();
  const existingExpiryMs = profileRow.pro_expires_at
    ? new Date(profileRow.pro_expires_at).getTime()
    : 0;
  const baseMs =
    profileRow.is_pro &&
    Number.isFinite(existingExpiryMs) &&
    existingExpiryMs > nowMs
      ? existingExpiryMs
      : nowMs;

  const newExpiresAt = new Date(
    baseMs + plan.durationDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const effectiveSaleId =
    saleId || `gumroad_${resolvedUserId}_${Date.now()}`;

  const { data: insertedPayment, error: insertErr } = await adminClient
    .from("payments")
    .insert({
      user_id: resolvedUserId,
      payment_id: effectiveSaleId,
      transaction_id: effectiveSaleId,
      plan_id: plan.id,
      amount: plan.priceUsd,
      amount_usd: plan.priceUsd,
      currency: "USD",
      status: "succeeded",
      status_tag: resourceName || "sale",
      payment_method: "gumroad",
      payment_provider: "gumroad",
      raw_response: payload,
      metadata: {
        gateway: "gumroad",
        event: resourceName,
        plan_id: plan.id,
        duration_days: plan.durationDays,
        email: buyerEmail,
        subscription_id: readStringField(payload, "subscription_id"),
      },
    })
    .select("id")
    .single();

  if (insertErr) {
    if (insertErr.code === "23505") {
      return NextResponse.json(
        { ok: true, already_processed: true, sale_id: effectiveSaleId },
        { status: 200 }
      );
    }
    return NextResponse.json(
      { ok: false, error: insertErr.message },
      { status: 500 }
    );
  }

  const { error: updateErr } = await adminClient
    .from("profiles")
    .update({
      is_pro: true,
      pro_expires_at: newExpiresAt,
      pro_plan: plan.id,
    })
    .eq("id", resolvedUserId);

  if (updateErr) {
    return NextResponse.json(
      { ok: false, error: updateErr.message },
      { status: 500 }
    );
  }

  // Best-effort sync for subscriptions, subscription_history, and analytics
  try {
    const nowIso = new Date(nowMs).toISOString();
    await adminClient
      .from("subscriptions")
      .update({ status: "expired", updated_at: nowIso })
      .eq("user_id", resolvedUserId)
      .eq("status", "active");

    const { data: subRow } = await adminClient
      .from("subscriptions")
      .insert({
        user_id: resolvedUserId,
        plan_type: plan.id,
        status: "active",
        started_at: nowIso,
        expires_at: newExpiresAt,
        auto_renew: true,
        payment_provider: "gumroad",
        external_subscription_id:
          readStringField(payload, "subscription_id") ?? effectiveSaleId,
        grant_type: "paid",
        notes: `Gumroad (${resourceName || "sale"}) - ${plan.id}`,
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
        action: "gumroad_activate",
        previous_status: profileRow.is_pro ? "active" : null,
        new_status: "active",
        previous_expires_at: profileRow.pro_expires_at ?? null,
        new_expires_at: newExpiresAt,
        reason: `دفع عبر Gumroad (${effectiveSaleId})`,
      });
    }

    await adminClient.from("analytics_events").insert({
      event_name: "pro_subscribed",
      user_id: resolvedUserId,
      metadata: {
        source: "gumroad",
        plan_id: plan.id,
        amount_usd: plan.priceUsd,
        event: resourceName,
      },
    });
  } catch {
    // Non-blocking audit/analytics sync
  }

  return NextResponse.json({
    ok: true,
    action: "activated",
    user_id: resolvedUserId,
    plan_id: plan.id,
    pro_expires_at: newExpiresAt,
    sale_id: effectiveSaleId,
  });
}
