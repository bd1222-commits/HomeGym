"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Gift,
  History,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  Subscription,
  SubscriptionHistory,
  SubscriptionPlanType,
  SubscriptionStatus,
} from "@/types/database";

export interface EnrichedSubscription extends Subscription {
  user_display_name: string | null;
}

export interface EnrichedSubscriptionHistory extends SubscriptionHistory {
  user_display_name: string | null;
  changed_by_name: string | null;
}

interface SearchUserOption {
  id: string;
  display_name: string | null;
  email: string | null;
  is_pro: boolean;
}

interface SubscriptionsManagerClientProps {
  initialSubscriptions: EnrichedSubscription[];
  initialTotal: number;
  initialHistory: EnrichedSubscriptionHistory[];
  activeCount: number;
  expiringSoonCount: number;
}

const PAGE_SIZE = 20;

const PLAN_LABELS: Record<SubscriptionPlanType, string> = {
  monthly: "شهري",
  quarterly: "ربع سنوي",
  yearly: "سنوي",
  custom: "مخصص",
};

const STATUS_META: Record<
  SubscriptionStatus,
  { label: string; badgeClass: string }
> = {
  active: {
    label: "نشط",
    badgeClass: "border-[#C8FF00]/30 bg-[#C8FF00]/10 text-[#C8FF00]",
  },
  expired: {
    label: "منتهي",
    badgeClass: "border-white/15 bg-white/5 text-[#9CA3AF]",
  },
  cancelled: {
    label: "ملغي",
    badgeClass: "border-red-500/30 bg-red-500/10 text-red-300",
  },
  pending: {
    label: "قيد الانتظار",
    badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  },
  past_due: {
    label: "متأخر السداد",
    badgeClass: "border-[#FF6B00]/30 bg-[#FF6B00]/10 text-[#FF6B00]",
  },
};

export function SubscriptionsManagerClient({
  initialSubscriptions,
  initialTotal,
  initialHistory,
  activeCount,
  expiringSoonCount,
}: SubscriptionsManagerClientProps) {
  const [subscriptions, setSubscriptions] =
    useState<EnrichedSubscription[]>(initialSubscriptions);
  const [total, setTotal] = useState(initialTotal);
  const [history, setHistory] =
    useState<EnrichedSubscriptionHistory[]>(initialHistory);
  const [page, setPage] = useState(1);
  const [activeTotal, setActiveTotal] = useState(activeCount);
  const [expiringTotal, setExpiringTotal] = useState(expiringSoonCount);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | SubscriptionStatus>(
    "all"
  );
  const [planFilter, setPlanFilter] = useState<"all" | SubscriptionPlanType>(
    "all"
  );
  const [grantFilter, setGrantFilter] = useState<
    "all" | "paid" | "admin_free_grant"
  >("all");
  const [expiringOnly, setExpiringOnly] = useState(false);

  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal state for creating / extending / cancelling subscriptions
  const [modalOpen, setModalOpen] = useState(false);
  const [modalAction, setModalAction] = useState<
    "activate" | "grant_free" | "extend" | "cancel"
  >("activate");
  const [targetUserId, setTargetUserId] = useState("");
  const [targetUserName, setTargetUserName] = useState("");
  const [targetSubId, setTargetSubId] = useState<string | null>(null);
  const [userSearchTerm, setUserSearchTerm] = useState("");
  const [userOptions, setUserOptions] = useState<SearchUserOption[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  const [planType, setPlanType] = useState<SubscriptionPlanType>("monthly");
  const [durationDays, setDurationDays] = useState(30);
  const [reason, setReason] = useState("");
  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [renderNowMs] = useState(() => Date.now());

  const fetchSubscriptions = useCallback(
    async (targetPage: number) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const supabase = createClient();

        let matchedUserIds: string[] | null = null;
        if (search.trim()) {
          const { data: userLookup } = await supabase.rpc("admin_list_users", {
            p_search: search.trim(),
            p_plan: "all",
            p_activity: "all",
            p_date_from: null,
            p_date_to: null,
            p_limit: 50,
            p_offset: 0,
          });
          const foundUsers =
            (userLookup as { users?: Array<{ id: string }> } | null)?.users ??
            [];
          matchedUserIds = foundUsers.map((u) => u.id);
          if (matchedUserIds.length === 0) {
            setSubscriptions([]);
            setTotal(0);
            setPage(1);
            return;
          }
        }

        let query = supabase
          .from("subscriptions")
          .select("*", { count: "exact" })
          .order("created_at", { ascending: false });

        if (matchedUserIds) {
          query = query.in("user_id", matchedUserIds);
        }
        if (statusFilter !== "all") {
          query = query.eq("status", statusFilter);
        }
        if (planFilter !== "all") {
          query = query.eq("plan_type", planFilter);
        }
        if (grantFilter !== "all") {
          query = query.eq("grant_type", grantFilter);
        }
        if (expiringOnly) {
          const nowIso = new Date().toISOString();
          const soonIso = new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000
          ).toISOString();
          query = query
            .eq("status", "active")
            .gte("expires_at", nowIso)
            .lte("expires_at", soonIso);
        }

        const from = (targetPage - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        const { data: rows, count, error } = await query.range(from, to);

        if (error) throw error;

        const subRows = (rows ?? []) as Subscription[];
        const userIds = Array.from(new Set(subRows.map((s) => s.user_id)));

        const namesMap = new Map<string, string | null>();
        if (userIds.length > 0) {
          const { data: profs } = await supabase
            .from("profiles")
            .select("id, display_name")
            .in("id", userIds);
          for (const p of profs ?? []) {
            namesMap.set(p.id, p.display_name);
          }
        }

        setSubscriptions(
          subRows.map((s) => ({
            ...s,
            user_display_name: namesMap.get(s.user_id) ?? null,
          }))
        );
        setTotal(count ?? 0);
        setPage(targetPage);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "تعذر تحميل الاشتراكات."
        );
      } finally {
        setLoading(false);
      }
    },
    [expiringOnly, grantFilter, planFilter, search, statusFilter]
  );

  const refreshMetricsAndHistory = useCallback(async () => {
    const supabase = createClient();
    const nowIso = new Date().toISOString();
    const soonIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const [{ count: aCount }, { count: eCount }, { data: histRows }] =
      await Promise.all([
        supabase
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("status", "active"),
        supabase
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("status", "active")
          .gte("expires_at", nowIso)
          .lte("expires_at", soonIso),
        supabase
          .from("subscription_history")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(30),
      ]);

    setActiveTotal(aCount ?? 0);
    setExpiringTotal(eCount ?? 0);

    const typedHist = (histRows ?? []) as SubscriptionHistory[];
    const ids = Array.from(
      new Set(
        typedHist.flatMap((h) =>
          [h.user_id, h.changed_by].filter((v): v is string => Boolean(v))
        )
      )
    );
    const namesMap = new Map<string, string | null>();
    if (ids.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", ids);
      for (const p of profs ?? []) {
        namesMap.set(p.id, p.display_name);
      }
    }

    setHistory(
      typedHist.map((h) => ({
        ...h,
        user_display_name: namesMap.get(h.user_id) ?? null,
        changed_by_name: h.changed_by
          ? namesMap.get(h.changed_by) ?? null
          : null,
      }))
    );
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchSubscriptions(1);
    }, 300);
    return () => clearTimeout(t);
  }, [fetchSubscriptions]);

  useEffect(() => {
    if (!modalOpen || (modalAction !== "activate" && modalAction !== "grant_free")) {
      return;
    }
    const t = setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const supabase = createClient();
        const { data } = await supabase.rpc("admin_list_users", {
          p_search: userSearchTerm.trim() || null,
          p_plan: "all",
          p_activity: "all",
          p_date_from: null,
          p_date_to: null,
          p_limit: 8,
          p_offset: 0,
        });
        const list =
          (data as { users?: SearchUserOption[] } | null)?.users ?? [];
        setUserOptions(list);
      } finally {
        setSearchingUsers(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [modalAction, modalOpen, userSearchTerm]);

  const openCreateModal = (mode: "activate" | "grant_free") => {
    setModalAction(mode);
    setTargetUserId("");
    setTargetUserName("");
    setTargetSubId(null);
    setUserSearchTerm("");
    setPlanType("monthly");
    setDurationDays(30);
    setReason("");
    setConfirmStep(false);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openRowModal = (
    sub: EnrichedSubscription,
    action: "extend" | "cancel"
  ) => {
    setModalAction(action);
    setTargetUserId(sub.user_id);
    setTargetUserName(sub.user_display_name || sub.user_id.slice(0, 8));
    setTargetSubId(sub.id);
    setPlanType(sub.plan_type);
    setDurationDays(30);
    setReason("");
    setConfirmStep(false);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handlePlanChange = (nextPlan: SubscriptionPlanType) => {
    setPlanType(nextPlan);
    if (nextPlan === "monthly") setDurationDays(30);
    else if (nextPlan === "quarterly") setDurationDays(90);
    else if (nextPlan === "yearly") setDurationDays(365);
  };

  const handleSubmitModal = async () => {
    if (!targetUserId) {
      setErrorMsg("اختر المستخدم أولاً.");
      return;
    }
    if (!reason.trim()) {
      setErrorMsg("يرجى إدخال سبب الإجراء لتوثيقه في سجل الاشتراكات.");
      return;
    }
    if (!confirmStep) {
      setConfirmStep(true);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_manage_subscription", {
        p_user_id: targetUserId,
        p_action: modalAction,
        p_plan_type: planType,
        p_days: Math.max(1, Number(durationDays) || 30),
        p_reason: reason.trim(),
        p_subscription_id: targetSubId,
      });

      if (error) throw error;

      setModalOpen(false);
      setFeedback("تم تنفيذ إجراء الاشتراك وتحديث صلاحية المستخدم بنجاح.");
      await Promise.all([fetchSubscriptions(page), refreshMetricsAndHistory()]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "فشل تنفيذ إجراء الاشتراك."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            إدارة الاشتراكات
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            مصدر الحقيقة لصلاحية PRO مع فصل المنح المجانية عن التفعيل المدفوع وتوثيق السجل.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openCreateModal("grant_free")}
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 text-xs font-bold text-[#C8FF00] transition hover:bg-[#C8FF00]/20"
          >
            <Gift className="h-4 w-4" />
            منح اشتراك مجاني
          </button>
          <button
            type="button"
            onClick={() => openCreateModal("activate")}
            className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117] transition hover:brightness-95"
          >
            <Plus className="h-4 w-4" />
            تفعيل اشتراك يدوي
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>الاشتراكات النشطة</span>
            <Crown className="h-4 w-4 text-[#C8FF00]" />
          </div>
          <p className="font-numeric mt-2 text-2xl font-bold text-white">
            {activeTotal}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpiringOnly((prev) => !prev)}
          className={`cursor-pointer rounded-3xl border p-4 text-right transition ${
            expiringOnly
              ? "border-[#FF6B00] bg-[#FF6B00]/10"
              : "border-white/10 bg-[#1A1F29] hover:border-white/25"
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>تنتهي خلال 7 أيام</span>
            <CalendarClock className="h-4 w-4 text-[#FF6B00]" />
          </div>
          <p className="font-numeric mt-2 text-2xl font-bold text-[#FF6B00]">
            {expiringTotal}
          </p>
          <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
            {expiringOnly ? "يتم عرضها الآن (اضغط للإلغاء)" : "اضغط لتصفية المنتهية قريباً"}
          </p>
        </button>

        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>السجل المعروض</span>
            <Clock className="h-4 w-4 text-[#9CA3AF]" />
          </div>
          <p className="font-numeric mt-2 text-2xl font-bold text-white">
            {total}
          </p>
        </div>
      </section>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          {feedback}
        </div>
      )}
      {errorMsg && !modalOpen && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Filters */}
      <section className="grid grid-cols-1 gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم المستخدم أو البريد أو ID..."
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white placeholder-[#9CA3AF]/60 focus:border-[#C8FF00] focus:outline-none"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | SubscriptionStatus)
            }
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white focus:border-[#C8FF00] focus:outline-none"
          >
            <option value="all">كل الحالات</option>
            <option value="active">نشط (Active)</option>
            <option value="expired">منتهي (Expired)</option>
            <option value="cancelled">ملغي (Cancelled)</option>
            <option value="pending">قيد الانتظار (Pending)</option>
            <option value="past_due">متأخر السداد (Past Due)</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={planFilter}
            onChange={(e) =>
              setPlanFilter(e.target.value as "all" | SubscriptionPlanType)
            }
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white focus:border-[#C8FF00] focus:outline-none"
          >
            <option value="all">كل الخطط</option>
            <option value="monthly">شهري</option>
            <option value="quarterly">ربع سنوي</option>
            <option value="yearly">سنوي</option>
            <option value="custom">مخصص</option>
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            value={grantFilter}
            onChange={(e) =>
              setGrantFilter(
                e.target.value as "all" | "paid" | "admin_free_grant"
              )
            }
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white focus:border-[#C8FF00] focus:outline-none"
          >
            <option value="all">كل الأنواع (مدفوع ومنح)</option>
            <option value="paid">اشتراك مدفوع / يدوي</option>
            <option value="admin_free_grant">منحة مجانية إدارية</option>
          </select>
        </div>
      </section>

      {/* Subscriptions Table */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] overflow-hidden">
        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#C8FF00]" />
          </div>
        ) : subscriptions.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">
            لا توجد اشتراكات مطابقة حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-white/10 bg-[#0E1117]/60 text-[#9CA3AF]">
                <tr>
                  <th className="px-4 py-3 font-semibold">المستخدم</th>
                  <th className="px-4 py-3 font-semibold">الخطة والنوع</th>
                  <th className="px-4 py-3 font-semibold">الحالة</th>
                  <th className="px-4 py-3 font-semibold">البداية</th>
                  <th className="px-4 py-3 font-semibold">الانتهاء</th>
                  <th className="px-4 py-3 font-semibold">الملاحظة</th>
                  <th className="px-4 py-3 font-semibold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {subscriptions.map((sub) => {
                  const statusMeta = STATUS_META[sub.status];
                  const isExpiringSoon =
                    sub.status === "active" &&
                    sub.expires_at &&
                    new Date(sub.expires_at).getTime() - renderNowMs <=
                      7 * 24 * 60 * 60 * 1000 &&
                    new Date(sub.expires_at).getTime() > renderNowMs;

                  return (
                    <tr key={sub.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/users/${sub.user_id}`}
                          className="font-semibold text-white hover:text-[#C8FF00]"
                        >
                          {sub.user_display_name || sub.user_id.slice(0, 8)}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-white">
                          {PLAN_LABELS[sub.plan_type]}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-[#9CA3AF]">
                          {sub.grant_type === "admin_free_grant"
                            ? "منحة مجانية إدارية"
                            : `تفعيل (${sub.payment_provider})`}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="font-numeric px-4 py-3 text-[#9CA3AF]">
                        {new Date(sub.started_at).toLocaleDateString("ar-SA")}
                      </td>
                      <td className="font-numeric px-4 py-3">
                        {sub.expires_at ? (
                          <span
                            className={
                              isExpiringSoon
                                ? "font-bold text-[#FF6B00]"
                                : "text-white"
                            }
                          >
                            {new Date(sub.expires_at).toLocaleDateString(
                              "ar-SA"
                            )}
                            {isExpiringSoon ? " • قريباً" : ""}
                          </span>
                        ) : (
                          <span className="text-[#9CA3AF]">مفتوح</span>
                        )}
                      </td>
                      <td className="max-w-[200px] truncate px-4 py-3 text-[#9CA3AF]">
                        {sub.notes || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openRowModal(sub, "extend")}
                            className="cursor-pointer rounded-lg border border-white/15 bg-[#0E1117] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:border-[#C8FF00] hover:text-[#C8FF00]"
                          >
                            تمديد
                          </button>
                          {sub.status === "active" && (
                            <button
                              type="button"
                              onClick={() => openRowModal(sub, "cancel")}
                              className="cursor-pointer rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 hover:bg-red-500/20"
                            >
                              إلغاء
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-white/10 px-4 py-3 text-xs text-[#9CA3AF]">
            <span>
              صفحة <span className="font-numeric text-white">{page}</span> من{" "}
              <span className="font-numeric text-white">{totalPages}</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => void fetchSubscriptions(page - 1)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => void fetchSubscriptions(page + 1)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Subscription Change History */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
        <div className="mb-4 flex items-center gap-2">
          <History className="h-4 w-4 text-[#C8FF00]" />
          <h2 className="font-heading text-base font-bold text-white">
            سجل تغييرات الاشتراكات (آخر 30 إجراء)
          </h2>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-[#9CA3AF]">
            لا توجد تغييرات مسجلة في سجل الاشتراكات بعد.
          </p>
        ) : (
          <div className="space-y-2">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0E1117] px-4 py-3 text-xs"
              >
                <div>
                  <span className="font-bold text-white">
                    {item.user_display_name || item.user_id.slice(0, 8)}
                  </span>
                  <span className="mx-2 text-[#9CA3AF]">•</span>
                  <span className="rounded-md bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-[#C8FF00]">
                    {item.action}
                  </span>
                  <span className="mr-2 text-[#9CA3AF]">
                    ({item.previous_status ?? "—"} ← {item.new_status ?? "—"})
                  </span>
                  {item.reason && (
                    <p className="mt-1 text-[11px] text-[#9CA3AF]">
                      السبب: {item.reason}
                    </p>
                  )}
                </div>
                <div className="text-left text-[11px] text-[#9CA3AF]">
                  <p>بواسطة: {item.changed_by_name || "النظام"}</p>
                  <p className="font-numeric">
                    {new Date(item.created_at).toLocaleString("ar-SA")}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                {modalAction === "activate" && "تفعيل اشتراك يدوي"}
                {modalAction === "grant_free" && "منح اشتراك مجاني إداري"}
                {modalAction === "extend" && "تمديد الاشتراك"}
                {modalAction === "cancel" && "إلغاء الاشتراك"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalAction === "grant_free" && (
              <div className="flex items-start gap-2 rounded-2xl border border-[#C8FF00]/30 bg-[#C8FF00]/5 p-3 text-[11px] text-[#C8FF00]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  يتم تسجيل هذا الاشتراك كـ <strong>منحة مجانية إدارية</strong> ولا يُحتسب كدفعة مالية في تقارير الإيرادات.
                </span>
              </div>
            )}

            {(modalAction === "activate" || modalAction === "grant_free") ? (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-white">
                  اختر المستخدم
                </label>
                <input
                  type="search"
                  value={userSearchTerm}
                  onChange={(e) => setUserSearchTerm(e.target.value)}
                  placeholder="ابحث بالاسم أو البريد..."
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white focus:border-[#C8FF00] focus:outline-none"
                />
                {searchingUsers ? (
                  <p className="text-[11px] text-[#9CA3AF]">جارٍ البحث...</p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-[#0E1117] p-1.5">
                    {userOptions.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setTargetUserId(u.id);
                          setTargetUserName(u.display_name || u.email || u.id);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-right text-xs transition ${
                          targetUserId === u.id
                            ? "bg-[#C8FF00] font-bold text-[#0E1117]"
                            : "text-white hover:bg-white/5"
                        }`}
                      >
                        <span className="truncate">
                          {u.display_name || "بدون اسم"} ({u.email || u.id.slice(0, 8)})
                        </span>
                        {u.is_pro && (
                          <span className="mr-2 shrink-0 text-[10px] opacity-80">
                            PRO
                          </span>
                        )}
                      </button>
                    ))}
                    {userOptions.length === 0 && (
                      <p className="p-2 text-center text-[11px] text-[#9CA3AF]">
                        لا يوجد مستخدمون مطابقون.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-[#0E1117] px-3 py-2 text-xs text-white">
                المستخدم: <strong>{targetUserName}</strong>
              </div>
            )}

            {modalAction !== "cancel" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[#9CA3AF]">
                    نوع الخطة
                  </label>
                  <select
                    value={planType}
                    onChange={(e) =>
                      handlePlanChange(e.target.value as SubscriptionPlanType)
                    }
                    className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                  >
                    <option value="monthly">شهري (30 يوم)</option>
                    <option value="quarterly">ربع سنوي (90 يوم)</option>
                    <option value="yearly">سنوي (365 يوم)</option>
                    <option value="custom">مخصص</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#9CA3AF]">
                    المدة (بالأيام)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={durationDays}
                    onChange={(e) => setDurationDays(Number(e.target.value))}
                    className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                سبب التفعيل / التعديل (إلزامي)
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: تحويل بنكي مؤكد، تعويض فني، تجديد يدوي..."
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            {confirmStep && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  تأكيد نهائي: سيتم تعديل اشتراك{" "}
                  <strong>{targetUserName || targetUserId}</strong> وتحديث صلاحيته فوراً وتسجيل العملية في سجل التدقيق.
                </span>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitModal}
                className={`flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl text-xs font-bold transition ${
                  modalAction === "cancel"
                    ? "bg-red-500 text-white hover:bg-red-600"
                    : "bg-[#C8FF00] text-[#0E1117] hover:brightness-95"
                }`}
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {confirmStep ? "تأكيد التنفيذ الآن" : "متابعة"}
              </button>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[42px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF] hover:text-white"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
