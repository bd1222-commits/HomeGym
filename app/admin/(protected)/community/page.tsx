import {
  CommunityModerationClient,
  type EnrichedBan,
  type EnrichedReport,
} from "@/components/admin/CommunityModerationClient";
import { requireAdminServer } from "@/lib/admin/auth";
import type {
  ChatMessage,
  ChatRoomSetting,
  ReportItem,
  UserBan,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminCommunityPage() {
  const { supabase } = await requireAdminServer(["super_admin", "moderator"]);

  const [
    { data: msgRows, count: msgCount },
    { data: reportRows },
    { data: banRows },
    { data: roomRows },
  ] = await Promise.all([
    supabase
      .from("chat_messages")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(0, 19),
    supabase
      .from("reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("user_bans")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("chat_room_settings").select("*").order("room"),
  ]);

  const rawMsgs = (msgRows ?? []) as ChatMessage[];
  const rawReps = (reportRows ?? []) as ReportItem[];
  const rawBans = (banRows ?? []) as UserBan[];

  const profileIds = Array.from(
    new Set([
      ...rawMsgs.map((m) => m.user_id),
      ...rawReps.flatMap((r) => [r.reporter_id, r.reported_user_id]),
      ...rawBans.map((b) => b.user_id),
    ])
  );

  const profileMap = new Map<
    string,
    { id: string; display_name: string | null; is_pro: boolean; xp: number }
  >();
  if (profileIds.length > 0) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, display_name, is_pro, xp")
      .in("id", profileIds);
    for (const p of profs ?? []) {
      profileMap.set(p.id, p);
    }
  }

  const reportedMsgIds = Array.from(
    new Set(rawReps.map((r) => r.message_id))
  );
  const reportedMsgMap = new Map<
    string,
    { content: string; is_deleted: boolean }
  >();
  if (reportedMsgIds.length > 0) {
    const { data: repMsgs } = await supabase
      .from("chat_messages")
      .select("id, content, is_deleted")
      .in("id", reportedMsgIds);
    for (const m of repMsgs ?? []) {
      reportedMsgMap.set(m.id, {
        content: m.content,
        is_deleted: m.is_deleted,
      });
    }
  }

  const initialMessages: ChatMessage[] = rawMsgs.map((m) => ({
    ...m,
    author: profileMap.get(m.user_id) ?? null,
  }));

  const initialReports: EnrichedReport[] = rawReps.map((r) => {
    const msg = reportedMsgMap.get(r.message_id);
    return {
      ...r,
      reporter_name: profileMap.get(r.reporter_id)?.display_name ?? null,
      reported_user_name:
        profileMap.get(r.reported_user_id)?.display_name ?? null,
      message_content: msg?.content ?? null,
      message_deleted: msg?.is_deleted ?? false,
    };
  });

  const initialBans: EnrichedBan[] = rawBans.map((b) => ({
    ...b,
    user_name: profileMap.get(b.user_id)?.display_name ?? null,
  }));

  return (
    <CommunityModerationClient
      initialMessages={initialMessages}
      initialMessagesTotal={msgCount ?? 0}
      initialReports={initialReports}
      initialBans={initialBans}
      initialRoomSettings={(roomRows ?? []) as ChatRoomSetting[]}
    />
  );
}
