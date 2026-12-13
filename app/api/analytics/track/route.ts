import { NextResponse } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_EVENTS = new Set([
  "landing_view",
  "onboarding_start",
  "onboarding_complete",
  "account_created",
  "pricing_view",
  "pro_subscribed",
  "workout_completed",
  "page_active",
]);

export async function POST(request: Request) {
  if (!getSupabaseEnv()) {
    return NextResponse.json({ ok: false }, { status: 200 });
  }

  let body: {
    event_name?: string;
    session_id?: string;
    metadata?: Record<string, unknown>;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.event_name || !ALLOWED_EVENTS.has(body.event_name)) {
    return NextResponse.json({ error: "Invalid event" }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    await supabase.from("analytics_events").insert({
      event_name: body.event_name,
      user_id: user?.id ?? null,
      session_id:
        typeof body.session_id === "string" ? body.session_id.slice(0, 64) : null,
      metadata:
        body.metadata && typeof body.metadata === "object" ? body.metadata : {},
    });

    if (user?.id) {
      await supabase
        .from("profiles")
        .update({ last_active_at: new Date().toISOString() })
        .eq("id", user.id);
    }
  } catch {
    // Non-blocking analytics
  }

  return NextResponse.json({ ok: true });
}
