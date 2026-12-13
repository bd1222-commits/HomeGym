"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Loader2,
  MessageSquare,
  Save,
  Search,
  Settings2,
  ShieldOff,
  Trash2,
  VolumeX,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  ChatMessage,
  ChatRoom,
  ChatRoomSetting,
  ReportItem,
  UserBan,
} from "@/types/database";

export interface EnrichedReport extends ReportItem {
  reporter_name: string | null;
  reported_user_name: string | null;
  message_content: string | null;
  message_deleted: boolean;
}

export interface EnrichedBan extends UserBan {
  user_name: string | null;
}

interface CommunityModerationClientProps {
  initialMessages: ChatMessage[];
  initialMessagesTotal: number;
  initialReports: EnrichedReport[];
  initialBans: EnrichedBan[];
  initialRoomSettings: ChatRoomSetting[];
}

const PAGE_SIZE = 20;

const ROOM_LABELS: Record<ChatRoom, string> = {
  general: "عام",
  muscle: "العضلات",
  fat_loss: "التخسيس",
};

const BAN_LABELS: Record<UserBan["ban_type"], string> = {
  mute: "كتم مؤقت",
  chat_ban: "حظر من الدردشة",
  platform_ban: "حظر نهائي من المنصة",
};

export function CommunityModerationClient({
  initialMessages,
  initialMessagesTotal,
  initialReports,
  initialBans,
  initialRoomSettings,
}: CommunityModerationClientProps) {
  const [activeTab, setActiveTab] = useState<
    "messages" | "reports" | "bans" | "rooms"
  >("messages");

  // Messages state
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [messagesTotal, setMessagesTotal] = useState(initialMessagesTotal);
  const [msgPage, setMsgPage] = useState(1);
  const [msgSearch, setMsgSearch] = useState("");
  const [roomFilter, setRoomFilter] = useState<"all" | ChatRoom>("all");
  const [msgLoading, setMsgLoading] = useState(false);

  // Reports, Bans, Room settings
  const [reports, setReports] = useState<EnrichedReport[]>(initialReports);
  const [bans, setBans] = useState<EnrichedBan[]>(initialBans);
  const [roomSettings, setRoomSettings] =
    useState<ChatRoomSetting[]>(initialRoomSettings);

  // Ban Modal
  const [banModalOpen, setBanModalOpen] = useState(false);
  const [banUserId, setBanUserId] = useState("");
  const [banUserName, setBanUserName] = useState("");
  const [banType, setBanType] = useState<UserBan["ban_type"]>("mute");
  const [banHours, setBanHours] = useState("24");
  const [banReason, setBanReason] = useState("");
  const [banSaving, setBanSaving] = useState(false);

  const [savingRooms, setSavingRooms] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchMessages = useCallback(
    async (targetPage: number) => {
      setMsgLoading(true);
      try {
        const supabase = createClient();
        let query = supabase
          .from("chat_messages")
          .select("*", { count: "exact" })
          .order("created_at", { ascending: false });

        if (roomFilter !== "all") {
          query = query.eq("room", roomFilter);
        }
        if (msgSearch.trim()) {
          query = query.ilike("content", `%${msgSearch.trim()}%`);
        }

        const from = (targetPage - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        const { data: rows, count } = await query.range(from, to);

        const list = (rows ?? []) as ChatMessage[];
        const uids = Array.from(new Set(list.map((m) => m.user_id)));
        const authorMap = new Map<
          string,
          { id: string; display_name: string | null; is_pro: boolean; xp: number }
        >();
        if (uids.length > 0) {
          const { data: profs } = await supabase
            .from("profiles")
            .select("id, display_name, is_pro, xp")
            .in("id", uids);
          for (const p of profs ?? []) {
            authorMap.set(p.id, p);
          }
        }

        setMessages(
          list.map((m) => ({
            ...m,
            author: authorMap.get(m.user_id) ?? null,
          }))
        );
        setMessagesTotal(count ?? 0);
        setMsgPage(targetPage);
      } finally {
        setMsgLoading(false);
      }
    },
    [msgSearch, roomFilter]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchMessages(1);
    }, 300);
    return () => clearTimeout(t);
  }, [fetchMessages]);

  const handleSoftDeleteMessage = async (messageId: string, hide = true) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("chat_messages")
      .update({ is_deleted: hide })
      .eq("id", messageId);
    if (!error) {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, is_deleted: hide } : m))
      );
      setReports((prev) =>
        prev.map((r) =>
          r.message_id === messageId ? { ...r, message_deleted: hide } : r
        )
      );
      await supabase.rpc("admin_write_audit_log", {
        p_action: hide ? "delete_chat_message" : "restore_chat_message",
        p_entity_type: "chat_message",
        p_entity_id: messageId,
        p_old_values: null,
        p_new_values: { is_deleted: hide },
      });
      setFeedback(hide ? "تم إخفاء الرسالة." : "تمت استعادة الرسالة.");
    }
  };

  const handleReportStatus = async (
    reportId: string,
    status: ReportItem["status"],
    alsoDeleteMsgId?: string
  ) => {
    const supabase = createClient();
    if (alsoDeleteMsgId) {
      await handleSoftDeleteMessage(alsoDeleteMsgId, true);
    }
    const { error } = await supabase
      .from("reports")
      .update({ status, reviewed_at: new Date().toISOString() })
      .eq("id", reportId);
    if (!error) {
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, status } : r))
      );
      setFeedback("تم تحديث حالة البلاغ.");
    }
  };

  const openBanModal = (
    userId: string,
    userName: string,
    defaultType: UserBan["ban_type"] = "mute"
  ) => {
    setBanUserId(userId);
    setBanUserName(userName);
    setBanType(defaultType);
    setBanHours(defaultType === "mute" ? "24" : "");
    setBanReason("");
    setErrorMsg(null);
    setBanModalOpen(true);
  };

  const refreshBans = async () => {
    const supabase = createClient();
    const { data: banRows } = await supabase
      .from("user_bans")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    const typedBans = (banRows ?? []) as UserBan[];
    const uids = Array.from(new Set(typedBans.map((b) => b.user_id)));
    const names = new Map<string, string | null>();
    if (uids.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", uids);
      for (const p of profs ?? []) names.set(p.id, p.display_name);
    }
    setBans(
      typedBans.map((b) => ({
        ...b,
        user_name: names.get(b.user_id) ?? null,
      }))
    );
  };

  const handleApplyBan = async () => {
    if (!banReason.trim()) {
      setErrorMsg("أدخل سبب الإجراء.");
      return;
    }
    setBanSaving(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const parsedHours =
        banType === "mute" ? Math.max(1, Number(banHours) || 24) : null;
      const { error } = await supabase.rpc("admin_manage_user_ban", {
        p_user_id: banUserId,
        p_ban_type: banType,
        p_reason: banReason.trim(),
        p_hours: parsedHours,
        p_unban: false,
      });
      if (error) throw error;

      setBanModalOpen(false);
      setFeedback(`تم تنفيذ (${BAN_LABELS[banType]}) على ${banUserName}.`);
      await refreshBans();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر تنفيذ الحظر.");
    } finally {
      setBanSaving(false);
    }
  };

  const handleRevokeBan = async (ban: EnrichedBan) => {
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_manage_user_ban", {
      p_user_id: ban.user_id,
      p_ban_type: ban.ban_type,
      p_reason: "رفع الإجراء من لوحة الإشراف",
      p_hours: null,
      p_unban: true,
    });
    if (!error) {
      setFeedback("تم رفع الحظر/الكتم بنجاح.");
      await refreshBans();
    }
  };

  const handleSaveRoomSettings = async (setting: ChatRoomSetting) => {
    setSavingRooms(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("chat_room_settings")
        .update({
          is_enabled: setting.is_enabled,
          is_paused: setting.is_paused,
          read_only: setting.read_only,
          free_daily_limit: Math.max(0, Number(setting.free_daily_limit) || 0),
          updated_at: new Date().toISOString(),
        })
        .eq("room", setting.room);
      if (error) throw error;

      await supabase.rpc("admin_write_audit_log", {
        p_action: "update_chat_room_settings",
        p_entity_type: "chat_room_settings",
        p_entity_id: setting.room,
        p_old_values: null,
        p_new_values: setting,
      });
      setFeedback(
        `تم حفظ إعدادات غرفة ${ROOM_LABELS[setting.room]} وتطبيقها فوراً.`
      );
    } finally {
      setSavingRooms(false);
    }
  };

  const pendingReportsCount = reports.filter(
    (r) => r.status === "pending"
  ).length;
  const totalPages = Math.max(1, Math.ceil(messagesTotal / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-white">
          إدارة المجتمع والدردشة
        </h1>
        <p className="mt-1 text-xs text-[#9CA3AF]">
          مراقبة الرسائل المباشرة، معالجة البلاغات، الكتم والحظر، والتحكم بإعدادات غرف المجتمع.
        </p>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          {feedback}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "messages", label: "الرسائل", icon: MessageSquare },
          {
            key: "reports",
            label: `البلاغات (${pendingReportsCount} قيد المراجعة)`,
            icon: Flag,
          },
          { key: "bans", label: "سجل الحظر والكتم", icon: Ban },
          { key: "rooms", label: "إعدادات الغرف", icon: Settings2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() =>
                setActiveTab(
                  tab.key as "messages" | "reports" | "bans" | "rooms"
                )
              }
              className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition ${
                active
                  ? "bg-[#C8FF00] text-[#0E1117]"
                  : "border border-white/10 bg-[#1A1F29] text-[#9CA3AF] hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Messages Tab */}
      {activeTab === "messages" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 md:grid-cols-12">
            <div className="relative md:col-span-8">
              <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                type="search"
                value={msgSearch}
                onChange={(e) => setMsgSearch(e.target.value)}
                placeholder="بحث في محتوى الرسائل..."
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white"
              />
            </div>
            <div className="md:col-span-4">
              <select
                value={roomFilter}
                onChange={(e) =>
                  setRoomFilter(e.target.value as "all" | ChatRoom)
                }
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              >
                <option value="all">كل الغرف</option>
                <option value="general">غرفة عام</option>
                <option value="muscle">غرفة العضلات</option>
                <option value="fat_loss">غرفة التخسيس</option>
              </select>
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#1A1F29] overflow-hidden">
            {msgLoading ? (
              <div className="flex h-48 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#C8FF00]" />
              </div>
            ) : messages.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#9CA3AF]">
                لا توجد رسائل مطابقة.
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-wrap items-center justify-between gap-3 p-4 ${
                      m.is_deleted ? "opacity-50" : ""
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs">
                        <Link
                          href={`/admin/users/${m.user_id}`}
                          className="font-bold text-white hover:text-[#C8FF00]"
                        >
                          {m.author?.display_name || m.user_id.slice(0, 8)}
                        </Link>
                        <span className="rounded-full bg-[#0E1117] px-2 py-0.5 text-[10px] text-[#9CA3AF]">
                          {ROOM_LABELS[m.room]}
                        </span>
                        <span className="font-numeric text-[10px] text-[#9CA3AF]">
                          {new Date(m.created_at).toLocaleString("ar-SA")}
                        </span>
                        {m.is_deleted && (
                          <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] text-red-300">
                            محذوفة
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-white/90">{m.content}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleSoftDeleteMessage(m.id, !m.is_deleted)
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {m.is_deleted ? "استعادة" : "حذف"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openBanModal(
                            m.user_id,
                            m.author?.display_name || m.user_id.slice(0, 8),
                            "mute"
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300"
                      >
                        <VolumeX className="h-3.5 w-3.5" />
                        كتم / حظر
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-white/10 px-4 py-3 text-xs text-[#9CA3AF]">
                <span>
                  صفحة <span className="font-numeric text-white">{msgPage}</span>{" "}
                  من{" "}
                  <span className="font-numeric text-white">{totalPages}</span>
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={msgPage <= 1}
                    onClick={() => void fetchMessages(msgPage - 1)}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={msgPage >= totalPages}
                    onClick={() => void fetchMessages(msgPage + 1)}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reports Tab */}
      {activeTab === "reports" && (
        <section className="space-y-3">
          {reports.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-10 text-center text-xs text-[#9CA3AF]">
              لا توجد بلاغات مسجلة حتى الآن.
            </div>
          ) : (
            reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[#FF6B00]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#FF6B00]">
                      {rep.status === "pending" ? "قيد المراجعة" : rep.status}
                    </span>
                    <span className="text-[#9CA3AF]">
                      المُبلَّغ عنه:{" "}
                      <strong className="text-white">
                        {rep.reported_user_name || rep.reported_user_id}
                      </strong>
                    </span>
                    <span className="text-[#9CA3AF]">
                      بواسطة: {rep.reporter_name || rep.reporter_id.slice(0, 8)}
                    </span>
                  </div>
                  <span className="font-numeric text-[11px] text-[#9CA3AF]">
                    {new Date(rep.created_at).toLocaleString("ar-SA")}
                  </span>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs">
                  <p className="text-[#9CA3AF]">السبب: {rep.reason}</p>
                  <p className="mt-1 text-white">
                    الرسالة: {rep.message_content || "—"}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleReportStatus(
                        rep.id,
                        "action_taken",
                        rep.message_id
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-red-500 px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    حذف الرسالة واعتماد البلاغ
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openBanModal(
                        rep.reported_user_id,
                        rep.reported_user_name ||
                          rep.reported_user_id.slice(0, 8),
                        "chat_ban"
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-300"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    حظر المستخدم
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReportStatus(rep.id, "dismissed")}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-3 py-1.5 text-[11px] text-[#9CA3AF]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    تجاهل البلاغ
                  </button>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {/* Bans Tab */}
      {activeTab === "bans" && (
        <section className="space-y-3">
          {bans.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-10 text-center text-xs text-[#9CA3AF]">
              سجل المخالفات والحظر نظيف حالياً.
            </div>
          ) : (
            bans.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">
                      {b.user_name || b.user_id}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        b.is_active
                          ? "bg-red-500/15 text-red-300"
                          : "bg-white/10 text-[#9CA3AF]"
                      }`}
                    >
                      {BAN_LABELS[b.ban_type]} •{" "}
                      {b.is_active ? "ساري" : "منتهي / مرفوع"}
                    </span>
                  </div>
                  <p className="text-[#9CA3AF]">السبب: {b.reason}</p>
                  <p className="font-numeric text-[11px] text-[#9CA3AF]">
                    تاريخ التنفيذ:{" "}
                    {new Date(b.created_at).toLocaleString("ar-SA")}
                    {b.expires_at
                      ? ` • ينتهي: ${new Date(b.expires_at).toLocaleString("ar-SA")}`
                      : " • دائم"}
                  </p>
                </div>

                {b.is_active && (
                  <button
                    type="button"
                    onClick={() => void handleRevokeBan(b)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-3 py-2 text-xs font-bold text-[#C8FF00]"
                  >
                    <ShieldOff className="h-4 w-4" />
                    رفع الحظر / فك الكتم
                  </button>
                )}
              </div>
            ))
          )}
        </section>
      )}

      {/* Room Settings Tab */}
      {activeTab === "rooms" && (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {roomSettings.map((rs) => (
            <div
              key={rs.room}
              className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 space-y-4"
            >
              <h3 className="font-heading text-lg font-bold text-white">
                غرفة: {ROOM_LABELS[rs.room]}
              </h3>

              <div className="space-y-2.5 text-xs text-white">
                <label className="flex cursor-pointer items-center justify-between">
                  <span>تفعيل الغرفة</span>
                  <input
                    type="checkbox"
                    checked={rs.is_enabled}
                    onChange={(e) =>
                      setRoomSettings((prev) =>
                        prev.map((item) =>
                          item.room === rs.room
                            ? { ...item, is_enabled: e.target.checked }
                            : item
                        )
                      )
                    }
                    className="h-4 w-4 accent-[#C8FF00]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between">
                  <span>إيقاف الدردشة مؤقتاً</span>
                  <input
                    type="checkbox"
                    checked={rs.is_paused}
                    onChange={(e) =>
                      setRoomSettings((prev) =>
                        prev.map((item) =>
                          item.room === rs.room
                            ? { ...item, is_paused: e.target.checked }
                            : item
                        )
                      )
                    }
                    className="h-4 w-4 accent-[#FF6B00]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between">
                  <span>للقراءة فقط (Read-only)</span>
                  <input
                    type="checkbox"
                    checked={rs.read_only}
                    onChange={(e) =>
                      setRoomSettings((prev) =>
                        prev.map((item) =>
                          item.room === rs.room
                            ? { ...item, read_only: e.target.checked }
                            : item
                        )
                      )
                    }
                    className="h-4 w-4 accent-[#C8FF00]"
                  />
                </label>

                <div>
                  <label className="mb-1 block text-[#9CA3AF]">
                    حد رسائل Free اليومي
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={rs.free_daily_limit}
                    onChange={(e) =>
                      setRoomSettings((prev) =>
                        prev.map((item) =>
                          item.room === rs.room
                            ? {
                                ...item,
                                free_daily_limit: Number(e.target.value),
                              }
                            : item
                        )
                      )
                    }
                    className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={savingRooms}
                onClick={() => void handleSaveRoomSettings(rs)}
                className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
              >
                <Save className="h-4 w-4" />
                حفظ إعدادات {ROOM_LABELS[rs.room]}
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Ban / Mute Modal */}
      {banModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-3xl border border-red-500/30 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-red-300">
                <AlertTriangle className="h-5 w-5" />
                <h3 className="font-heading text-base font-bold text-white">
                  إجراء إشرافي على {banUserName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBanModalOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                نوع العقوبة
              </label>
              <select
                value={banType}
                onChange={(e) =>
                  setBanType(e.target.value as UserBan["ban_type"])
                }
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              >
                <option value="mute">كتم مؤقت في الدردشة</option>
                <option value="chat_ban">حظر دائم من الدردشة</option>
                <option value="platform_ban">حظر نهائي من المنصة</option>
              </select>
            </div>

            {banType === "mute" && (
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  مدة الكتم (بالساعات)
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={banHours}
                  onChange={(e) => setBanHours(e.target.value)}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                السبب (يظهر في سجل المخالفات)
              </label>
              <input
                type="text"
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="مثال: إزعاج متكرر / إعلانات غير مصرح بها"
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={banSaving}
                onClick={handleApplyBan}
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-red-500 text-xs font-bold text-white"
              >
                {banSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                تأكيد تنفيذ الإجراء
              </button>
              <button
                type="button"
                onClick={() => setBanModalOpen(false)}
                className="min-h-[42px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
