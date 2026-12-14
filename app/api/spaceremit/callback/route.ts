import { NextResponse } from "next/server";
import { verifyAndActivateSpaceremitPayment } from "@/lib/spaceremit/server";

interface RawWebhookPayload {
  payment_id?: string;
  id?: string;
  spaceremit_code?: string;
  SP_payment_code?: string;
  plan_id?: string;
  notes?: string;
  data?: {
    id?: string;
    payment_id?: string;
    notes?: string;
  };
}

async function parseWebhookBody(request: Request): Promise<RawWebhookPayload> {
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return (await request.json()) as RawWebhookPayload;
  }
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const formData = await request.formData();
    return Object.fromEntries(formData.entries()) as unknown as RawWebhookPayload;
  }
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as RawWebhookPayload;
  } catch {
    return {};
  }
}

export async function GET() {
  return NextResponse.json({ ok: true }, { status: 200 });
}

export async function POST(request: Request) {
  let body: RawWebhookPayload = {};
  try {
    body = await parseWebhookBody(request);
  } catch {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  const paymentId =
    body.payment_id ??
    body.data?.payment_id ??
    body.data?.id ??
    body.id ??
    body.spaceremit_code ??
    body.SP_payment_code ??
    "";

  if (typeof paymentId !== "string" || !paymentId.trim()) {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  if (
    !process.env.SPACEREMIT_SECRET_KEY?.trim() ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  ) {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  const result = await verifyAndActivateSpaceremitPayment({
    paymentId: paymentId.trim(),
    expectedPlanId: typeof body.plan_id === "string" ? body.plan_id : null,
  });

  if (!result.ok) {
    if (result.alreadyProcessed) {
      return NextResponse.json({ ok: true, already_processed: true });
    }
    if (result.status === 503) {
      return NextResponse.json({ ok: true }, { status: 200 });
    }
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }

  return NextResponse.json({
    ok: true,
    user_id: result.userId,
    plan_id: result.planId,
    pro_expires_at: result.proExpiresAt,
    status_tag: result.statusTag,
  });
}
