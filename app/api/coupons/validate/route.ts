import { NextResponse } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!getSupabaseEnv()) {
    return NextResponse.json(
      { valid: false, reason: "إعدادات الخادم غير مكتملة." },
      { status: 500 }
    );
  }

  let body: { code?: string } = {};
  try {
    body = (await request.json()) as { code?: string };
  } catch {
    return NextResponse.json(
      { valid: false, reason: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("validate_coupon", {
    p_code: body.code ?? "",
  });

  if (error) {
    return NextResponse.json(
      { valid: false, reason: "تعذّر التحقق من الكوبون حالياً." },
      { status: 500 }
    );
  }

  return NextResponse.json(data);
}
