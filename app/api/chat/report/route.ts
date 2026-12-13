import { NextResponse } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!getSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase configuration missing" },
      { status: 500 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { messageId?: string; room?: string; reason?: string } = {};
  try {
    body = (await request.json()) as {
      messageId?: string;
      room?: string;
      reason?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (!body.messageId || typeof body.messageId !== "string") {
    return NextResponse.json(
      { error: "messageId is required" },
      { status: 400 }
    );
  }

  const { data: msg, error: msgErr } = await supabase
    .from("chat_messages")
    .select("id, user_id, room")
    .eq("id", body.messageId)
    .maybeSingle();

  if (msgErr || !msg) {
    return NextResponse.json({ error: "Message not found" }, { status: 404 });
  }

  if (msg.user_id === user.id) {
    return NextResponse.json(
      { error: "Cannot report your own message" },
      { status: 400 }
    );
  }

  const { error: insertErr } = await supabase.from("reports").insert({
    message_id: msg.id,
    reporter_id: user.id,
    reported_user_id: msg.user_id,
    room: msg.room,
    reason:
      typeof body.reason === "string" && body.reason.trim()
        ? body.reason.trim().slice(0, 200)
        : "محتوى غير مناسب",
  });

  if (insertErr && insertErr.code !== "23505") {
    return NextResponse.json(
      { error: "Failed to save report" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    reportedMessageId: msg.id,
    alreadyReported: insertErr?.code === "23505",
  });
}
