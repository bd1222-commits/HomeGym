"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCheck, Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface BellItem {
  id: string;
  is_read: boolean;
  delivered_at: string;
  notification: {
    id: string;
    title: string;
    body: string;
    notification_type: string;
  } | null;
}

export function NotificationBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<BellItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from("notification_logs")
          .select(
            "id, is_read, delivered_at, notifications(id, title, body, notification_type)"
          )
          .eq("user_id", userId)
          .order("delivered_at", { ascending: false })
          .limit(15);

        if (!active) return;

        const normalized: BellItem[] = (data ?? []).map((row) => {
          const rawNotif = (
            row as {
              notifications?:
                | BellItem["notification"]
                | BellItem["notification"][];
            }
          ).notifications;
          return {
            id: row.id as string,
            is_read: Boolean(row.is_read),
            delivered_at: row.delivered_at as string,
            notification: Array.isArray(rawNotif)
              ? (rawNotif[0] ?? null)
              : (rawNotif ?? null),
          };
        });
        setItems(normalized);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [userId]);

  const unreadCount = items.filter((i) => !i.is_read).length;

  const markAllRead = async () => {
    const unreadIds = items.filter((i) => !i.is_read).map((i) => i.id);
    if (unreadIds.length === 0) return;

    const supabase = createClient();
    const { error } = await supabase
      .from("notification_logs")
      .update({
        is_read: true,
        read_at: new Date().toISOString(),
        status: "read",
      })
      .in("id", unreadIds);

    if (!error) {
      setItems((prev) => prev.map((i) => ({ ...i, is_read: true })));
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="الإشعارات"
        className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-[#1A1F29] text-white transition hover:border-[#C8FF00]/50"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="font-numeric absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF6B00] px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 p-4 pt-16">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#C8FF00]" />
                <h2 className="font-heading text-base font-bold text-white">
                  الإشعارات
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllRead()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#C8FF00]/10 px-2.5 py-1 text-[11px] font-bold text-[#C8FF00]"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    تحديد الكل كمقروء
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {loading ? (
              <div className="flex h-32 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-[#C8FF00]" />
              </div>
            ) : items.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#9CA3AF]">
                لا توجد إشعارات جديدة في صندوقك حالياً.
              </p>
            ) : (
              <div className="max-h-80 space-y-2.5 overflow-y-auto">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3.5 text-xs ${
                      item.is_read
                        ? "border-white/10 bg-[#0E1117]/70 opacity-75"
                        : "border-[#C8FF00]/30 bg-[#0E1117]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-heading font-bold text-white">
                        {item.notification?.title ?? "إشعار"}
                      </p>
                      {!item.is_read && (
                        <span className="h-2 w-2 rounded-full bg-[#C8FF00]" />
                      )}
                    </div>
                    <p className="mt-1 leading-relaxed text-[#9CA3AF]">
                      {item.notification?.body ?? ""}
                    </p>
                    <p className="font-numeric mt-1.5 text-[10px] text-[#9CA3AF]/70">
                      {new Date(item.delivered_at).toLocaleString("ar-SA")}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
