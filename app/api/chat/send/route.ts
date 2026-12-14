import { NextResponse } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { FREE_MESSAGES_LIMIT, getSubscriptionAccessState } from "@/lib/subscriptions";
import type { ChatRoom } from "@/types/database";

const VALID_ROOMS = new Set<ChatRoom>(["general", "muscle", "fat_loss"]);

export async function POST(request: Request) {
  if (!getSupabaseEnv()) {
    return NextResponse.json(
      { error: "إعدادات الخادم غير مكتملة." },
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
      { error: "يجب تسجيل الدخول أولاً." },
      { status: 401 }
    );
  }

  let body: { room?: string; content?: string } = {};
  try {
    body = (await request.json()) as { room?: string; content?: string };
  } catch {
    return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 });
  }

  const room = body.room as ChatRoom;
  if (!VALID_ROOMS.has(room)) {
    return NextResponse.json({ error: "غرفة الدردشة غير صالحة." }, { status: 400 });
  }

  const trimmed = typeof body.content === "string" ? body.content.trim() : "";
  if (!trimmed) {
    return NextResponse.json({ error: "لا يمكن إرسال رسالة فارغة." }, { status: 400 });
  }
  if (trimmed.length > 300) {
    return NextResponse.json(
      { error: "الرسالة تتجاوز الحد الأقصى (300 حرف)." },
      { status: 400 }
    );
  }

  const { data: profileRow, error: profileErr } = await supabase
    .from("profiles")
    .select(
      "id, is_pro, pro_expires_at, pro_plan, trial_started_at, created_at, free_messages_used, is_banned, banned_until"
    )
    .eq("id", user.id)
    .maybeSingle();

  if (profileErr || !profileRow) {
    return NextResponse.json(
      { error: "تعذر التحقق من حساب المستخدم." },
      { status: 404 }
    );
  }

  const access = getSubscriptionAccessState(profileRow);

  if (!access.hasActivePro) {
    if (access.isLocked) {
      return NextResponse.json(
        {
          error:
            "انتهت مدة التجربة المجانية (24 ساعة). اشترك في باقة Pro لمواصلة استخدام الدردشة والمنصة.",
          code: "TRIAL_EXPIRED",
        },
        { status: 403 }
      );
    }
    if (room !== "general") {
      return NextResponse.json(
        {
          error: "هذه الغرفة متاحة لمشتركي HomeGym PRO فقط.",
          code: "PRO_REQUIRED",
        },
        { status: 403 }
      );
    }
    if (access.freeMessagesRemaining <= 0) {
      return NextResponse.json(
        {
          error: `لقد استنفدت رسائلك المجانية الـ ${FREE_MESSAGES_LIMIT}. قم بالترقية إلى HomeGym PRO لإرسال رسائل غير محدودة.`,
          code: "FREE_LIMIT_REACHED",
          free_messages_used: access.freeMessagesUsed,
        },
        { status: 403 }
      );
    }
  }

  const { data: inserted, error: insertErr } = await supabase
    .from("chat_messages")
    .insert({
      user_id: user.id,
      room,
      content: trimmed,
    })
    .select("id, user_id, room, content, is_deleted, created_at")
    .single();

  if (insertErr || !inserted) {
    const rawMsg = insertErr?.message ?? "";
    if (rawMsg.includes("Free message limit")) {
      return NextResponse.json(
        {
          error: `لقد استنفدت رسائلك المجانية الـ ${FREE_MESSAGES_LIMIT}. قم بالترقية إلى HomeGym PRO لإرسال رسائل غير محدودة.`,
          code: "FREE_LIMIT_REACHED",
          free_messages_used: FREE_MESSAGES_LIMIT,
        },
        { status: 403 }
      );
    }
    if (rawMsg.includes("Free trial expired")) {
      return NextResponse.json(
        {
          error:
            "انتهت مدة التجربة المجانية (24 ساعة). اشترك في باقة Pro للمتابعة.",
          code: "TRIAL_EXPIRED",
        },
        { status: 403 }
      );
    }
    return NextResponse.json(
      { error: "تعذر إرسال الرسالة حالياً. حاول مرة أخرى." },
      { status: 403 }
    );
  }

  const { data: updatedProfile } = await supabase
    .from("profiles")
    .select("free_messages_used")
    .eq("id", user.id)
    .maybeSingle();

  return NextResponse.json({
    ok: true,
    message: inserted,
    free_messages_used:
      typeof updatedProfile?.free_messages_used === "number"
        ? updatedProfile.free_messages_used
        : access.hasActivePro
          ? access.freeMessagesUsed
          : access.freeMessagesUsed + 1,
  });
}
