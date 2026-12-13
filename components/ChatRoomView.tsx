"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Crown,
  Flag,
  Loader2,
  Lock,
  MessageSquare,
  Send,
} from "lucide-react";
import { getRankInfo } from "@/lib/ranks";
import { createClient } from "@/lib/supabase/client";
import type {
  ChatAuthor,
  ChatMessage,
  ChatRoom,
  ChatRoomSetting,
  UserBan,
} from "@/types/database";

interface ChatRoomViewProps {
  currentUserId: string;
  currentUserAuthor: ChatAuthor;
  isPro: boolean;
  initialMessages: ChatMessage[];
  initialTodayCount: number;
  roomSettings?: ChatRoomSetting[];
  activeBan?: Pick<
    UserBan,
    "id" | "ban_type" | "reason" | "expires_at" | "is_active"
  > | null;
}

const ROOM_TABS: Array<{ id: ChatRoom; label: string; proOnly: boolean }> = [
  { id: "general", label: "عام", proOnly: false },
  { id: "muscle", label: "العضلات", proOnly: true },
  { id: "fat_loss", label: "التخسيس", proOnly: true },
];

const FREE_DAILY_LIMIT = 2;
const MAX_CHARS = 300;
const COOLDOWN_SECONDS = 3;
const REPORTED_STORAGE_KEY = "homegym_reported_messages_v1";

interface RawJoinedMessage {
  id: string;
  user_id: string;
  room: ChatRoom;
  content: string;
  is_deleted: boolean;
  created_at: string;
  profiles: ChatAuthor | ChatAuthor[] | null;
}

function normalizeMessageRow(row: RawJoinedMessage): ChatMessage {
  const joined = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return {
    id: row.id,
    user_id: row.user_id,
    room: row.room,
    content: row.content,
    is_deleted: row.is_deleted,
    created_at: row.created_at,
    author: joined ?? null,
  };
}

function formatMessageTime(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("ar-SA", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(isoDate));
  } catch {
    return "";
  }
}

export function ChatRoomView({
  currentUserId,
  currentUserAuthor,
  isPro,
  initialMessages,
  initialTodayCount,
  roomSettings = [],
  activeBan = null,
}: ChatRoomViewProps) {
  const [activeRoom, setActiveRoom] = useState<ChatRoom>("general");
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [todayCount, setTodayCount] = useState(initialTodayCount);
  const [cooldown, setCooldown] = useState(0);
  const [reportedIds, setReportedIds] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = window.localStorage.getItem(REPORTED_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const authorsCacheRef = useRef<Map<string, ChatAuthor>>(new Map());
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const initialMountRef = useRef(true);

  useEffect(() => {
    authorsCacheRef.current.set(currentUserId, currentUserAuthor);
    for (const msg of initialMessages) {
      if (msg.author) {
        authorsCacheRef.current.set(msg.user_id, msg.author);
      }
    }
  }, [currentUserAuthor, currentUserId, initialMessages]);

  const currentRoomConfig = useMemo(
    () => roomSettings.find((r) => r.room === activeRoom) ?? null,
    [activeRoom, roomSettings]
  );

  const isRoomDisabled = currentRoomConfig?.is_enabled === false;
  const isRoomPaused = currentRoomConfig?.is_paused === true;
  const isRoomReadOnly = currentRoomConfig?.read_only === true;
  const effectiveDailyLimit =
    currentRoomConfig && activeRoom === "general"
      ? currentRoomConfig.free_daily_limit
      : FREE_DAILY_LIMIT;

  const isRoomLocked = useMemo(() => {
    if (isRoomDisabled) return true;
    if (isPro) return false;
    return activeRoom !== "general";
  }, [activeRoom, isPro, isRoomDisabled]);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeRoom]);

  // 3-second cooldown ticker
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Load room messages when switching rooms (skip initial load of 'general')
  useEffect(() => {
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }

    if (isRoomLocked) return;

    let cancelled = false;
    const supabase = createClient();

    async function loadRoomMessages() {
      setLoadingRoom(true);
      setErrorMsg(null);
      const { data, error } = await supabase
        .from("chat_messages")
        .select(
          "id, user_id, room, content, is_deleted, created_at, profiles(id, display_name, is_pro, xp)"
        )
        .eq("room", activeRoom)
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .limit(50);

      if (cancelled) return;

      if (error) {
        setErrorMsg("تعذّر تحميل رسائل الغرفة الآن.");
        setLoadingRoom(false);
        return;
      }

      const normalized = ((data ?? []) as RawJoinedMessage[])
        .map(normalizeMessageRow)
        .reverse();

      for (const msg of normalized) {
        if (msg.author) {
          authorsCacheRef.current.set(msg.user_id, msg.author);
        }
      }

      setMessages(normalized);
      setLoadingRoom(false);
    }

    void loadRoomMessages();

    return () => {
      cancelled = true;
    };
  }, [activeRoom, isRoomLocked]);

  // Subscribe to Supabase Realtime (postgres_changes) for active room
  useEffect(() => {
    if (isRoomLocked) return;

    const supabase = createClient();
    const channel = supabase
      .channel(`homegym-chat-${activeRoom}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `room=eq.${activeRoom}`,
        },
        async (payload) => {
          const raw = payload.new as Omit<ChatMessage, "author">;
          if (raw.is_deleted) return;

          let author = authorsCacheRef.current.get(raw.user_id) ?? null;
          if (!author) {
            const { data } = await supabase
              .from("profiles")
              .select("id, display_name, is_pro, xp")
              .eq("id", raw.user_id)
              .maybeSingle();

            if (data) {
              author = data as ChatAuthor;
              authorsCacheRef.current.set(raw.user_id, author);
            }
          }

          setMessages((prev) => {
            if (prev.some((m) => m.id === raw.id)) return prev;
            const next = [...prev, { ...raw, author }];
            return next.slice(-50);
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "chat_messages",
          filter: `room=eq.${activeRoom}`,
        },
        (payload) => {
          const updated = payload.new as Omit<ChatMessage, "author">;
          if (updated.is_deleted) {
            setMessages((prev) => prev.filter((m) => m.id !== updated.id));
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeRoom, isRoomLocked]);

  const remainingFreeMessages = Math.max(0, effectiveDailyLimit - todayCount);
  const reachedFreeLimit = !isPro && remainingFreeMessages === 0;
  const cannotWriteReason = activeBan
    ? `تم تقييد المشاركة في الدردشة (${activeBan.reason}).`
    : isRoomPaused
      ? "تم إيقاف الدردشة مؤقتاً في هذه الغرفة من قبل الإشراف."
      : isRoomReadOnly
        ? "هذه الغرفة في وضع القراءة فقط حالياً."
        : null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      sending ||
      isRoomLocked ||
      Boolean(cannotWriteReason) ||
      cooldown > 0 ||
      reachedFreeLimit
    ) {
      return;
    }

    const trimmed = content.trim();
    if (!trimmed) return;
    if (trimmed.length > MAX_CHARS) {
      setErrorMsg("الرسالة تتجاوز الحد الأقصى (300 حرف).");
      return;
    }

    setSending(true);
    setErrorMsg(null);

    try {
      const supabase = createClient();

      // Re-verify daily count for free users before insert
      if (!isPro) {
        const startOfDay = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
        const { count } = await supabase
          .from("chat_messages")
          .select("id", { count: "exact", head: true })
          .eq("user_id", currentUserId)
          .gte("created_at", startOfDay);

        const actualCount = count ?? todayCount;
        setTodayCount(actualCount);
        if (actualCount >= effectiveDailyLimit) {
          setErrorMsg(
            `بلغت الحد اليومي للخطة المجانية (${effectiveDailyLimit} رسائل يومياً). قم بالترقية لإرسال بلا حدود.`
          );
          setSending(false);
          return;
        }
      }

      const { data, error } = await supabase
        .from("chat_messages")
        .insert({
          user_id: currentUserId,
          room: activeRoom,
          content: trimmed,
        })
        .select("id, user_id, room, content, is_deleted, created_at")
        .single();

      if (error || !data) {
        setErrorMsg("تعذّر إرسال الرسالة. حاول مرة أخرى.");
        setSending(false);
        return;
      }

      const insertedMsg: ChatMessage = {
        ...(data as Omit<ChatMessage, "author">),
        author: currentUserAuthor,
      };

      setMessages((prev) => {
        if (prev.some((m) => m.id === insertedMsg.id)) return prev;
        return [...prev, insertedMsg].slice(-50);
      });

      if (!isPro) {
        setTodayCount((prev) => prev + 1);
      }

      setContent("");
      setCooldown(COOLDOWN_SECONDS);
      setSending(false);
    } catch {
      setErrorMsg("حدث خطأ أثناء الإرسال.");
      setSending(false);
    }
  };

  const handleReport = async (messageId: string) => {
    if (reportedIds[messageId]) return;

    const nextReported = { ...reportedIds, [messageId]: true };
    setReportedIds(nextReported);
    try {
      window.localStorage.setItem(
        REPORTED_STORAGE_KEY,
        JSON.stringify(nextReported)
      );
    } catch {
      // Ignore storage error
    }

    try {
      await fetch("/api/chat/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId, room: activeRoom }),
      });
    } catch {
      // Keep local reported marker
    }
  };

  return (
    <div className="flex min-h-[76dvh] flex-col justify-between gap-4">
      {/* Room Tabs */}
      <div className="space-y-3">
        <div
          className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-[#1A1F29] p-1.5"
          role="tablist"
        >
          {ROOM_TABS.map((tab) => {
            const isActive = activeRoom === tab.id;
            const lockedTab = tab.proOnly && !isPro;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setErrorMsg(null);
                  setActiveRoom(tab.id);
                }}
                className={`flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-all ${
                  isActive
                    ? "bg-[#C8FF00] text-[#0E1117]"
                    : "text-[#9CA3AF] hover:text-white"
                }`}
              >
                {lockedTab && <Lock className="h-3 w-3" />}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Free User Daily Allowance Pill */}
        {!isPro && !isRoomLocked && (
          <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#1A1F29] px-3.5 py-2 text-xs">
            <span className="text-[#9CA3AF]">
              رسائلك المتبقية اليوم في الغرفة العامة:
            </span>
            <span className="font-numeric font-bold text-[#C8FF00]">
              {remainingFreeMessages} / {effectiveDailyLimit}
            </span>
          </div>
        )}
      </div>

      {/* Main Chat Feed or Locked Banner */}
      {isRoomDisabled ? (
        <div className="my-auto space-y-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0E1117] text-amber-300">
            <Lock className="h-7 w-7" />
          </div>
          <h2 className="font-heading text-lg font-extrabold text-white">
            هذه الغرفة غير متاحة حالياً
          </h2>
          <p className="text-xs text-[#9CA3AF]">
            تم تعطيل هذه الغرفة مؤقتاً من قِبل فريق الإشراف.
          </p>
        </div>
      ) : isRoomLocked ? (
        <div className="my-auto space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0E1117] text-[#C8FF00]">
            <Lock className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-heading text-lg font-extrabold text-white">
              غرفة {ROOM_TABS.find((t) => t.id === activeRoom)?.label} لمشتركي PRO
            </h2>
            <p className="text-xs leading-relaxed text-[#9CA3AF]">
              بإمكانك التفاعل في الغرفة العامة مجاناً (رسالتين يومياً)، أو الترقية
              إلى <strong className="text-white">HomeGym PRO</strong> لفتح غرف
              العضلات والتخسيس والرسائل غير المحدودة.
            </p>
          </div>
          <Link
            href="/pricing"
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3 text-sm font-bold text-[#0E1117]"
          >
            <Crown className="h-4 w-4" />
            <span>الترقية إلى HomeGym PRO</span>
          </Link>
        </div>
      ) : (
        <>
          <div className="flex-1 space-y-3 overflow-y-auto rounded-3xl border border-white/10 bg-[#1A1F29]/70 p-4 max-h-[54dvh] min-h-[300px]">
            {loadingRoom ? (
              <div className="flex h-48 items-center justify-center">
                <Loader2 className="h-7 w-7 animate-spin text-[#C8FF00]" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center gap-2 text-center text-xs text-[#9CA3AF]">
                <MessageSquare className="h-7 w-7 text-[#C8FF00]/70" />
                <p>لا توجد رسائل في هذه الغرفة بعد. ابدأ التحية!</p>
              </div>
            ) : (
              messages.map((msg) => {
                const isOwn = msg.user_id === currentUserId;
                const authorName =
                  msg.author?.display_name?.trim() || "بطل HomeGym";
                const authorRank = getRankInfo(msg.author?.xp ?? 0).title;
                const isReported = Boolean(reportedIds[msg.id]);

                return (
                  <article
                    key={msg.id}
                    className={`rounded-2xl border p-3.5 ${
                      isOwn
                        ? "border-[#C8FF00]/30 bg-[#0E1117]"
                        : "border-white/10 bg-[#1A1F29]"
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-heading text-xs font-bold text-white">
                          {authorName}
                        </span>
                        {msg.author?.is_pro && (
                          <span className="rounded bg-[#C8FF00] px-1.5 py-0.5 text-[9px] font-bold text-[#0E1117]">
                            PRO
                          </span>
                        )}
                        <span className="rounded-md bg-[#0E1117] px-2 py-0.5 text-[10px] text-[#C8FF00]">
                          {authorRank}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-numeric text-[10px] text-[#9CA3AF]">
                          {formatMessageTime(msg.created_at)}
                        </span>
                        {!isOwn && (
                          <button
                            type="button"
                            onClick={() => void handleReport(msg.id)}
                            disabled={isReported}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] transition-colors ${
                              isReported
                                ? "text-[#C8FF00]"
                                : "text-[#9CA3AF] hover:bg-white/5 hover:text-white"
                            }`}
                            title="إبلاغ عن هذه الرسالة"
                          >
                            {isReported ? (
                              <>
                                <Check className="h-3 w-3" />
                                <span>تم الإبلاغ</span>
                              </>
                            ) : (
                              <>
                                <Flag className="h-3 w-3" />
                                <span>إبلاغ</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-sm leading-relaxed break-words text-[#FFFFFF]">
                      {msg.content}
                    </p>
                  </article>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Composer & Anti-Spam Controls */}
          <form onSubmit={handleSend} className="space-y-2">
            {errorMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {cannotWriteReason ? (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-center text-xs text-amber-200">
                {cannotWriteReason}
              </div>
            ) : reachedFreeLimit ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#C8FF00]/30 bg-[#1A1F29] p-3.5 text-xs">
                <span className="text-[#9CA3AF]">
                  انتهت رسائلك المجانية اليوم ({effectiveDailyLimit}/
                  {effectiveDailyLimit}).
                </span>
                <Link
                  href="/pricing"
                  className="shrink-0 rounded-xl bg-[#C8FF00] px-3 py-2 font-bold text-[#0E1117]"
                >
                  افتح PRO
                </Link>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/15 bg-[#1A1F29] p-2.5">
                <textarea
                  rows={2}
                  maxLength={MAX_CHARS}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="اكتب رسالة تشجيعية أو شارك إنجازك اليوم..."
                  className="w-full resize-none bg-transparent px-1.5 py-1 text-sm text-white placeholder-[#9CA3AF]/60 focus:outline-none"
                />

                <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2">
                  <div className="font-numeric flex items-center gap-2 text-[11px] text-[#9CA3AF]">
                    <span
                      className={
                        content.length >= MAX_CHARS ? "text-red-400" : ""
                      }
                    >
                      {content.length} / {MAX_CHARS}
                    </span>
                    {cooldown > 0 && (
                      <span className="text-[#C8FF00]">
                        انتظر {cooldown}ث
                      </span>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={
                      sending || cooldown > 0 || content.trim().length === 0
                    }
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 py-1.5 text-xs font-bold text-[#0E1117] transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[#0E1117] disabled:text-[#9CA3AF]"
                  >
                    {sending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>إرسال</span>
                  </button>
                </div>
              </div>
            )}
          </form>
        </>
      )}
    </div>
  );
}
