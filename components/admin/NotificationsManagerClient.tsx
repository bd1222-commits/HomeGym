"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Info,
  Loader2,
  Send,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { NotificationItem } from "@/types/database";

interface SearchUserOption {
  id: string;
  display_name: string | null;
  email: string | null;
}

interface NotificationsManagerClientProps {
  initialNotifications: NotificationItem[];
  initialTotal: number;
}

const PAGE_SIZE = 20;

const TYPE_LABELS: Record<string, string> = {
  general: "عام",
  announcement: "إعلان مهم",
  offer: "عرض وخصم",
  workout: "تذكير تمرين",
  system: "تحديث النظام",
};

const AUDIENCE_LABELS: Record<NotificationItem["audience_type"], string> = {
  all: "جميع المستخدمين",
  pro: "مشتركو PRO فقط",
  free: "مستخدمو Free فقط",
  inactive: "المستخدمون غير النشطين (+7 أيام)",
  single_user: "مستخدم محدد",
};

const STATUS_META: Record<
  NotificationItem["status"],
  { label: string; className: string }
> = {
  sent: {
    label: "تم الإرسال",
    className: "border-[#C8FF00]/30 bg-[#C8FF00]/10 text-[#C8FF00]",
  },
  scheduled: {
    label: "مجدول",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  },
  draft: {
    label: "مسودة",
    className: "border-white/15 bg-white/5 text-[#9CA3AF]",
  },
  failed: {
    label: "فشل",
    className: "border-red-500/30 bg-red-500/10 text-red-300",
  },
};

export function NotificationsManagerClient({
  initialNotifications,
  initialTotal,
}: NotificationsManagerClientProps) {
  const [items, setItems] = useState<NotificationItem[]>(initialNotifications);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  // Form
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [notificationType, setNotificationType] = useState("general");
  const [audience, setAudience] =
    useState<NotificationItem["audience_type"]>("all");
  const [userSearch, setUserSearch] = useState("");
  const [userOptions, setUserOptions] = useState<SearchUserOption[]>([]);
  const [targetUserId, setTargetUserId] = useState("");
  const [targetUserName, setTargetUserName] = useState("");
  const [scheduledFor, setScheduledFor] = useState("");

  const [previewOpen, setPreviewOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchHistory = useCallback(async (targetPage: number) => {
    setLoading(true);
    try {
      const supabase = createClient();
      const from = (targetPage - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, count } = await supabase
        .from("notifications")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);
      setItems((data ?? []) as NotificationItem[]);
      setTotal(count ?? 0);
      setPage(targetPage);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (audience !== "single_user") return;
    const t = setTimeout(async () => {
      const supabase = createClient();
      const { data } = await supabase.rpc("admin_list_users", {
        p_search: userSearch.trim() || null,
        p_plan: "all",
        p_activity: "all",
        p_date_from: null,
        p_date_to: null,
        p_limit: 8,
        p_offset: 0,
      });
      setUserOptions(
        (data as { users?: SearchUserOption[] } | null)?.users ?? []
      );
    }, 250);
    return () => clearTimeout(t);
  }, [audience, userSearch]);

  const handleSend = async () => {
    setErrorMsg(null);
    setFeedback(null);

    if (!title.trim() || !body.trim()) {
      setErrorMsg("أدخل عنوان الإشعار ومحتواه.");
      return;
    }
    if (audience === "single_user" && !targetUserId) {
      setErrorMsg("اختر المستخدم المستهدف.");
      return;
    }

    setSending(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("admin_send_notification", {
        p_title: title.trim(),
        p_body: body.trim(),
        p_type: notificationType,
        p_audience: audience,
        p_target_user_id: audience === "single_user" ? targetUserId : null,
        p_scheduled_for: scheduledFor
          ? new Date(scheduledFor).toISOString()
          : null,
      });

      if (error) throw error;

      const res = data as {
        id: string;
        status: string;
        recipient_count: number;
      };

      if (res.status === "scheduled") {
        setFeedback("تمت جدولة الإشعار بنجاح للوقت المحدد.");
      } else {
        setFeedback(
          `تم تأكيد إرسال الإشعار داخل التطبيق إلى ${res.recipient_count} مستخدم.`
        );
      }

      setTitle("");
      setBody("");
      setScheduledFor("");
      setPreviewOpen(false);
      await fetchHistory(1);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "فشل إرسال الإشعار."
      );
    } finally {
      setSending(false);
    }
  };

  const handleDispatchScheduledNow = async (item: NotificationItem) => {
    setSending(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("admin_send_notification", {
        p_title: item.title,
        p_body: item.body,
        p_type: item.notification_type,
        p_audience: item.audience_type,
        p_target_user_id: item.target_user_id,
        p_scheduled_for: null,
      });
      if (error) throw error;
      await supabase
        .from("notifications")
        .update({ status: "sent", sent_at: new Date().toISOString() })
        .eq("id", item.id);
      const res = data as { recipient_count: number };
      setFeedback(`تم إرسال الإشعار المجدول إلى ${res.recipient_count} مستخدم.`);
      await fetchHistory(page);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر الإرسال.");
    } finally {
      setSending(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-white">
          مركز الإشعارات
        </h1>
        <p className="mt-1 text-xs text-[#9CA3AF]">
          إرسال وجدولة الإشعارات داخل التطبيق مع تتبع حالة التسليم وعدد المستلمين الفعلي.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-[#1A1F29] p-4 text-xs text-[#9CA3AF]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#C8FF00]" />
        <span>
          تصل الإشعارات فوراً إلى صندوق إشعارات المستخدم داخل المنصة (`notification_logs`)، والبنية جاهزة لإضافة Web Push عند تفعيل مفاتيح VAPID مستقبلاً.
        </span>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Compose Form */}
        <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#C8FF00]" />
            <h2 className="font-heading text-base font-bold text-white">
              إنشاء إشعار جديد
            </h2>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              عنوان الإشعار
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: تحدي نهاية الأسبوع بدأ الآن"
              className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#9CA3AF]">
              محتوى الرسالة
            </label>
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="اكتب نص الإشعار الواضح للمستخدمين..."
              className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-3 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                نوع الإشعار
              </label>
              <select
                value={notificationType}
                onChange={(e) => setNotificationType(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
              >
                {Object.entries(TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                الفئة المستهدفة
              </label>
              <select
                value={audience}
                onChange={(e) =>
                  setAudience(
                    e.target.value as NotificationItem["audience_type"]
                  )
                }
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
              >
                {Object.entries(AUDIENCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {audience === "single_user" && (
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3">
              <label className="block text-xs text-[#9CA3AF]">
                اختر المستخدم المحدد
              </label>
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="ابحث بالاسم أو البريد..."
                className="min-h-[38px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
              />
              <div className="max-h-32 space-y-1 overflow-y-auto">
                {userOptions.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setTargetUserId(u.id);
                      setTargetUserName(u.display_name || u.email || u.id);
                    }}
                    className={`block w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-right text-xs ${
                      targetUserId === u.id
                        ? "bg-[#C8FF00] font-bold text-[#0E1117]"
                        : "text-white hover:bg-white/5"
                    }`}
                  >
                    {u.display_name || "بدون اسم"} ({u.email || u.id.slice(0, 8)})
                  </button>
                ))}
              </div>
              {targetUserName && (
                <p className="text-[11px] text-[#C8FF00]">
                  المختار: {targetUserName}
                </p>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs text-[#9CA3AF]">
              <Calendar className="h-3.5 w-3.5" />
              جدولة الإرسال (اتركه فارغاً للإرسال الفوري)
            </label>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-[#0E1117] px-4 text-xs font-semibold text-white"
            >
              <Eye className="h-4 w-4" />
              معاينة
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleSend()}
              className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {scheduledFor ? "جدولة الإشعار" : "إرسال الآن"}
            </button>
          </div>
        </section>

        {/* Sent & Scheduled History */}
        <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-base font-bold text-white">
              سجل الإشعارات ({total})
            </h2>
          </div>

          {loading ? (
            <div className="flex h-48 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#C8FF00]" />
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#9CA3AF]">
              لا توجد إشعارات مرسلة أو مجدولة بعد.
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => {
                const statusInfo = STATUS_META[item.status];
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-white/10 bg-[#0E1117] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusInfo.className}`}
                        >
                          {statusInfo.label}
                        </span>
                        <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[10px] text-[#9CA3AF]">
                          {TYPE_LABELS[item.notification_type] ??
                            item.notification_type}
                        </span>
                        <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[10px] text-white">
                          {AUDIENCE_LABELS[item.audience_type]}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
                        <Users className="h-3.5 w-3.5 text-[#C8FF00]" />
                        <span className="font-numeric text-white">
                          {item.recipient_count}
                        </span>
                        <span>مستلم</span>
                      </div>
                    </div>

                    <h3 className="font-heading text-sm font-bold text-white">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#9CA3AF]">{item.body}</p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#9CA3AF]">
                      <span className="font-numeric inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {item.status === "scheduled" && item.scheduled_for
                          ? `مجدول لـ: ${new Date(item.scheduled_for).toLocaleString("ar-SA")}`
                          : new Date(
                              item.sent_at || item.created_at
                            ).toLocaleString("ar-SA")}
                      </span>

                      {item.status === "scheduled" && (
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => void handleDispatchScheduledNow(item)}
                          className="cursor-pointer rounded-lg border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-2.5 py-1 text-[11px] font-bold text-[#C8FF00]"
                        >
                          إرسال فوري الآن
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs text-[#9CA3AF]">
              <span>
                صفحة <span className="font-numeric text-white">{page}</span> من{" "}
                <span className="font-numeric text-white">{totalPages}</span>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => void fetchHistory(page - 1)}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => void fetchHistory(page + 1)}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Preview Modal */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-bold text-white">
                معاينة الإشعار للمستخدم
              </h3>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-2xl border border-[#C8FF00]/30 bg-[#0E1117] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-[10px] text-[#9CA3AF]">
                <span className="text-[#C8FF00] font-bold">
                  {TYPE_LABELS[notificationType] ?? "إشعار"}
                </span>
                <span>الآن</span>
              </div>
              <p className="font-heading text-sm font-bold text-white">
                {title || "عنوان الإشعار"}
              </p>
              <p className="text-xs leading-relaxed text-[#9CA3AF]">
                {body || "سيظهر محتوى الإشعار هنا كما يراه المستخدم داخل التطبيق."}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
