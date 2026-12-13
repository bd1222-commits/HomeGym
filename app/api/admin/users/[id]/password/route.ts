import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { getAdminContext } from "@/lib/admin/auth";
import { getSupabaseEnv } from "@/lib/supabase/env";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAdminContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "غير مصرح: هذه العملية متاحة للمسؤول الرئيسي فقط." },
      { status: 403 }
    );
  }

  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: "معرف المستخدم غير صالح." }, { status: 400 });
  }

  let body: { mode?: string; newPassword?: string } = {};
  try {
    body = (await request.json()) as { mode?: string; newPassword?: string };
  } catch {
    return NextResponse.json({ error: "طلب غير صالح." }, { status: 400 });
  }

  // Fetch authoritative email from DB on server
  const { data: detailData, error: detailError } = await ctx.supabase.rpc(
    "admin_get_user_detail",
    { p_user_id: id }
  );

  if (detailError || !detailData) {
    return NextResponse.json({ error: "تعذر العثور على المستخدم." }, { status: 404 });
  }

  const targetEmail = (
    detailData as { user?: { email?: string | null } }
  )?.user?.email?.trim();

  if (body.mode === "send_reset") {
    if (!targetEmail) {
      return NextResponse.json(
        { error: "لا يوجد بريد إلكتروني مسجل لهذا الحساب." },
        { status: 400 }
      );
    }

    const origin =
      request.headers.get("origin") ||
      new URL(request.url).origin;

    const { error: resetErr } = await ctx.supabase.auth.resetPasswordForEmail(
      targetEmail,
      { redirectTo: `${origin}/auth/reset-password` }
    );

    if (resetErr) {
      return NextResponse.json(
        { error: resetErr.message || "تعذر إرسال رابط إعادة تعيين كلمة المرور." },
        { status: 400 }
      );
    }

    await ctx.supabase.rpc("admin_write_audit_log", {
      p_action: "admin_send_password_reset",
      p_entity_type: "auth_user",
      p_entity_id: id,
      p_old_values: null,
      p_new_values: { email: targetEmail },
    });

    return NextResponse.json({
      ok: true,
      message: `تم إرسال رابط إعادة تعيين كلمة المرور إلى ${targetEmail}.`,
    });
  }

  if (body.mode === "set_password") {
    const newPassword = body.newPassword ?? "";
    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "يجب أن تكون كلمة المرور الجديدة 8 أحرف على الأقل." },
        { status: 400 }
      );
    }

    const env = getSupabaseEnv();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!env || !serviceRoleKey) {
      return NextResponse.json(
        {
          error:
            "يتطلب تغيير كلمة المرور مباشرةً إعداد متغير SUPABASE_SERVICE_ROLE_KEY على الخادم (.env.local) لاستخدام Supabase Auth Admin API. يمكنك حالياً استخدام خيار «إرسال رابط إعادة تعيين كلمة المرور».",
        },
        { status: 503 }
      );
    }

    const adminClient = createSupabaseAdmin(env.url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { error: updateErr } = await adminClient.auth.admin.updateUserById(
      id,
      { password: newPassword }
    );

    if (updateErr) {
      return NextResponse.json(
        { error: updateErr.message || "تعذر تحديث كلمة المرور عبر Auth Admin." },
        { status: 400 }
      );
    }

    await ctx.supabase.rpc("admin_write_audit_log", {
      p_action: "admin_set_user_password",
      p_entity_type: "auth_user",
      p_entity_id: id,
      p_old_values: null,
      p_new_values: { updated_via_admin_api: true },
    });

    return NextResponse.json({
      ok: true,
      message: "تم تغيير كلمة مرور المستخدم بأمان عبر Supabase Auth Admin API.",
    });
  }

  return NextResponse.json({ error: "نوع العملية غير معروف." }, { status: 400 });
}
