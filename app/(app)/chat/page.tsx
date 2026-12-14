import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ChatRoomView } from "@/components/ChatRoomView";
import { SubscriptionPaywall } from "@/components/SubscriptionPaywall";
import { getSubscriptionAccessState } from "@/lib/subscriptions";
import { createClient } from "@/lib/supabase/server";
import type {
  ChatAuthor,
  ChatMessage,
  ChatRoom,
  ChatRoomSetting,
  Profile,
  UserBan,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المجتمع | الدردشة المباشرة",
  description: "غرف التشجيع والدردشة المباشرة لمشتركي HomeGym.",
};

interface RawInitialMessage {
  id: string;
  user_id: string;
  room: ChatRoom;
  content: string;
  is_deleted: boolean;
  created_at: string;
  profiles: ChatAuthor | ChatAuthor[] | null;
}

function isBanCurrentlyActive(expiresAt: string | null): boolean {
  if (!expiresAt) return true;
  return new Date(expiresAt).getTime() > Date.now();
}

export default async function ChatPage() {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/auth");
  }

  const [
    { data: profileData },
    { data: messagesData },
    { data: roomSettingsRows },
    { data: activeBansRows },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, display_name, is_pro, pro_expires_at, pro_plan, trial_started_at, created_at, free_messages_used, xp"
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("chat_messages")
      .select(
        "id, user_id, room, content, is_deleted, created_at, profiles(id, display_name, is_pro, xp)"
      )
      .eq("room", "general")
      .eq("is_deleted", false)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("chat_room_settings").select("*"),
    supabase
      .from("user_bans")
      .select("id, ban_type, reason, expires_at, is_active")
      .eq("user_id", user.id)
      .eq("is_active", true),
  ]);

  const activeBan = ((activeBansRows ?? []) as Array<
    Pick<UserBan, "id" | "ban_type" | "reason" | "expires_at" | "is_active">
  >).find((b) => isBanCurrentlyActive(b.expires_at));

  const profile = (profileData as Pick<
    Profile,
    | "id"
    | "display_name"
    | "is_pro"
    | "pro_expires_at"
    | "pro_plan"
    | "trial_started_at"
    | "created_at"
    | "free_messages_used"
    | "xp"
  > | null) ?? {
    id: user.id,
    display_name: user.email?.split("@")[0] ?? "بطل HomeGym",
    is_pro: false,
    pro_expires_at: null,
    pro_plan: null,
    trial_started_at: user.created_at ?? new Date().toISOString(),
    created_at: user.created_at ?? new Date().toISOString(),
    free_messages_used: 0,
    xp: 0,
  };

  const accessState = getSubscriptionAccessState(profile);

  if (accessState.isLocked) {
    return (
      <SubscriptionPaywall
        userId={user.id}
        userEmail={user.email ?? null}
        userName={profile.display_name}
        title={
          accessState.status === "pro_expired"
            ? "انتهى اشتراك HomeGym PRO"
            : "انتهت فترة التجربة المجانية (24 ساعة)"
        }
        description="بعد انتهاء اليوم التجريبي المجاني يتطلب استخدام المجتمع وغرف الدردشة اشتراك Pro نشطاً. اختر باقتك الآن وواصل التحدي."
      />
    );
  }

  const initialMessages: ChatMessage[] = ((messagesData ?? []) as RawInitialMessage[])
    .map((row) => ({
      id: row.id,
      user_id: row.user_id,
      room: row.room,
      content: row.content,
      is_deleted: row.is_deleted,
      created_at: row.created_at,
      author: Array.isArray(row.profiles) ? (row.profiles[0] ?? null) : row.profiles,
    }))
    .reverse();

  return (
    <main className="mx-auto w-full max-w-lg space-y-4 px-5 py-5 sm:px-6 sm:py-7">
      <header className="flex items-center justify-between">
        <BrandLogo href="/dashboard" compact />
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-1.5 text-xs font-semibold text-[#C8FF00]">
          <MessageSquare className="h-3.5 w-3.5" />
          <span>بث مباشر</span>
        </span>
      </header>

      <div className="space-y-1">
        <h1 className="font-heading text-2xl font-extrabold text-white">
          مجتمع HomeGym
        </h1>
        <p className="text-xs text-[#9CA3AF]">
          تواصل مع أبطال التمرين في المنزل وتبادلوا الحماس يومياً.
        </p>
      </div>

      <ChatRoomView
        currentUserId={user.id}
        currentUserAuthor={{
          id: profile.id,
          display_name: profile.display_name,
          is_pro: accessState.hasActivePro,
          xp: profile.xp,
        }}
        isPro={accessState.hasActivePro}
        initialMessages={initialMessages}
        initialFreeMessagesUsed={accessState.freeMessagesUsed}
        roomSettings={(roomSettingsRows ?? []) as ChatRoomSetting[]}
        activeBan={activeBan ?? null}
      />
    </main>
  );
}
