import { NextResponse } from "next/server";
import { verifyAndActivateSpaceremitPayment } from "@/lib/spaceremit/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!getSupabaseEnv()) {
    return NextResponse.json(
      { ok: false, error: "إعدادات الخادم غير مكتملة." },
      { status: 500 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { ok: false, error: "يجب تسجيل الدخول أولاً لإتمام تفعيل الاشتراك." },
      { status: 401 }
    );
  }

  let body: { payment_id?: string; plan_id?: string } = {};
  try {
    body = (await request.json()) as { payment_id?: string; plan_id?: string };
  } catch {
    return NextResponse.json(
      { ok: false, error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const paymentId = typeof body.payment_id === "string" ? body.payment_id.trim() : "";
  const planId = typeof body.plan_id === "string" ? body.plan_id.trim() : "";

  if (!paymentId || !planId) {
    return NextResponse.json(
      { ok: false, error: "معرف الدفع ومعرف الباقة مطلوبان." },
      { status: 400 }
    );
  }

  const result = await verifyAndActivateSpaceremitPayment({
    paymentId,
    expectedUserId: user.id,
    expectedPlanId: planId,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }

  return NextResponse.json({
    ok: true,
    plan_id: result.planId,
    pro_expires_at: result.proExpiresAt,
    status_tag: result.statusTag,
    amount_usd: result.amountUsd,
  });
}
