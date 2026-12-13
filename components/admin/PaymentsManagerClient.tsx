"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { PaymentRecord } from "@/types/database";

export interface EnrichedPayment extends PaymentRecord {
  user_display_name: string | null;
}

export interface PaymentSummaryStats {
  succeededTotal: number;
  succeededCount: number;
  failedCount: number;
  refundedTotal: number;
}

interface SearchUserOption {
  id: string;
  display_name: string | null;
  email: string | null;
}

interface PaymentsManagerClientProps {
  initialPayments: EnrichedPayment[];
  initialTotal: number;
  initialSummary: PaymentSummaryStats;
}

const PAGE_SIZE = 20;

const STATUS_BADGE: Record<
  PaymentRecord["status"],
  { label: string; className: string }
> = {
  succeeded: {
    label: "ناجحة",
    className: "border-[#C8FF00]/30 bg-[#C8FF00]/10 text-[#C8FF00]",
  },
  failed: {
    label: "فاشلة",
    className: "border-red-500/30 bg-red-500/10 text-red-300",
  },
  refunded: {
    label: "مستردة",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  },
  pending: {
    label: "معلقة",
    className: "border-white/15 bg-white/5 text-[#9CA3AF]",
  },
};

export function PaymentsManagerClient({
  initialPayments,
  initialTotal,
  initialSummary,
}: PaymentsManagerClientProps) {
  const [payments, setPayments] = useState<EnrichedPayment[]>(initialPayments);
  const [total, setTotal] = useState(initialTotal);
  const [summary, setSummary] = useState<PaymentSummaryStats>(initialSummary);
  const [page, setPage] = useState(1);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | PaymentRecord["status"]
  >("all");
  const [loading, setLoading] = useState(false);

  const [selectedPayment, setSelectedPayment] =
    useState<EnrichedPayment | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);

  // Record verified offline/manual bank transfer
  const [userQuery, setUserQuery] = useState("");
  const [userOptions, setUserOptions] = useState<SearchUserOption[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [amount, setAmount] = useState("89");
  const [currency, setCurrency] = useState("SAR");
  const [paymentMethod, setPaymentMethod] = useState("bank_transfer");
  const [transactionId, setTransactionId] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<
    "succeeded" | "failed" | "refunded" | "pending"
  >("succeeded");
  const [confirmSave, setConfirmSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchPayments = useCallback(
    async (targetPage: number) => {
      setLoading(true);
      try {
        const supabase = createClient();

        let matchedUserIds: string[] = [];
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
          matchedUserIds = (
            (userLookup as { users?: Array<{ id: string }> } | null)?.users ?? []
          ).map((u) => u.id);
        }

        let query = supabase
          .from("payments")
          .select("*", { count: "exact" })
          .order("created_at", { ascending: false });

        if (statusFilter !== "all") {
          query = query.eq("status", statusFilter);
        }

        if (search.trim()) {
          const safeTerm = search.trim().replaceAll(",", "");
          if (matchedUserIds.length > 0) {
            query = query.or(
              `transaction_id.ilike.%${safeTerm}%,user_id.in.(${matchedUserIds.join(",")})`
            );
          } else {
            query = query.ilike("transaction_id", `%${safeTerm}%`);
          }
        }

        const from = (targetPage - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        const { data: rows, count } = await query.range(from, to);

        const paymentRows = (rows ?? []) as PaymentRecord[];
        const ids = Array.from(new Set(paymentRows.map((r) => r.user_id)));
        const nameMap = new Map<string, string | null>();
        if (ids.length > 0) {
          const { data: profs } = await supabase
            .from("profiles")
            .select("id, display_name")
            .in("id", ids);
          for (const p of profs ?? []) {
            nameMap.set(p.id, p.display_name);
          }
        }

        setPayments(
          paymentRows.map((p) => ({
            ...p,
            user_display_name: nameMap.get(p.user_id) ?? null,
          }))
        );
        setTotal(count ?? 0);
        setPage(targetPage);
      } finally {
        setLoading(false);
      }
    },
    [search, statusFilter]
  );

  const refreshSummary = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from("payments")
      .select("amount, status")
      .limit(2000);
    const rows = (data ?? []) as Array<{ amount: number; status: string }>;
    setSummary({
      succeededTotal: rows
        .filter((r) => r.status === "succeeded")
        .reduce((acc, r) => acc + Number(r.amount || 0), 0),
      succeededCount: rows.filter((r) => r.status === "succeeded").length,
      failedCount: rows.filter((r) => r.status === "failed").length,
      refundedTotal: rows
        .filter((r) => r.status === "refunded")
        .reduce((acc, r) => acc + Number(r.amount || 0), 0),
    });
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchPayments(1);
    }, 300);
    return () => clearTimeout(t);
  }, [fetchPayments]);

  useEffect(() => {
    if (!recordOpen) return;
    const t = setTimeout(async () => {
      const supabase = createClient();
      const { data } = await supabase.rpc("admin_list_users", {
        p_search: userQuery.trim() || null,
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
  }, [recordOpen, userQuery]);

  const handleSaveManualPayment = async () => {
    setErrorMsg(null);
    if (!selectedUserId) {
      setErrorMsg("اختر المستخدم صاحب المعاملة.");
      return;
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMsg("أدخل مبلغاً مالياً صحيحاً أكبر من صفر.");
      return;
    }
    if (!transactionId.trim()) {
      setErrorMsg("أدخل مرجع العملية / رقم الحوالة الفعلي.");
      return;
    }
    if (!confirmSave) {
      setConfirmSave(true);
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("payments").insert({
        user_id: selectedUserId,
        amount: numAmount,
        currency,
        status: paymentStatus,
        payment_method: paymentMethod,
        payment_provider: "manual_verified",
        transaction_id: transactionId.trim(),
        metadata: { recorded_via: "admin_payments_console" },
      });
      if (error) throw error;

      await supabase.rpc("admin_write_audit_log", {
        p_action: "record_payment",
        p_entity_type: "payment",
        p_entity_id: transactionId.trim(),
        p_old_values: null,
        p_new_values: {
          user_id: selectedUserId,
          amount: numAmount,
          currency,
          status: paymentStatus,
          payment_method: paymentMethod,
        },
      });

      setRecordOpen(false);
      setConfirmSave(false);
      setTransactionId("");
      setFeedback("تم تسجيل المعاملة المالية الموثقة بنجاح.");
      await Promise.all([fetchPayments(1), refreshSummary()]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر حفظ المعاملة المالية."
      );
    } finally {
      setSaving(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            إدارة المدفوعات
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            سجل العمليات المالية الحقيقية فقط (منفصل تماماً عن المنح الإدارية المجانية).
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setRecordOpen(true);
            setConfirmSave(false);
            setErrorMsg(null);
          }}
          className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117] transition hover:brightness-95"
        >
          <Plus className="h-4 w-4" />
          توثيق حوالة / دفعة فعلية
        </button>
      </div>

      {/* Honest Gateway Readiness Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#1A1F29] p-4 text-xs text-[#9CA3AF]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#C8FF00]" />
        <div className="space-y-1">
          <p className="font-semibold text-white">
            حالة بوابة الدفع: جاهزة للربط المستقبلي (Webhooks غير مفعّلة محلياً)
          </p>
          <p>
            لا يتم تسجيل أي عملية دفع تلقائياً عند منح PRO مجانياً. تظهر هنا المعاملات المؤكدة برقم مرجعي فعلي أو القادمة من مزود الدفع عند ربط مفاتيح الـ Webhook.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          {feedback}
        </div>
      )}

      {/* KPI Cards */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>إجمالي المدفوعات</span>
            <CreditCard className="h-4 w-4 text-[#C8FF00]" />
          </div>
          <p className="font-numeric mt-2 text-2xl font-bold text-white">
            {summary.succeededTotal.toLocaleString("ar-SA")} ر.س
          </p>
        </div>
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>العمليات الناجحة</span>
            <CheckCircle2 className="h-4 w-4 text-[#C8FF00]" />
          </div>
          <p className="font-numeric mt-2 text-2xl font-bold text-[#C8FF00]">
            {summary.succeededCount}
          </p>
        </div>
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>العمليات الفاشلة</span>
            <XCircle className="h-4 w-4 text-red-400" />
          </div>
          <p className="font-numeric mt-2 text-2xl font-bold text-red-300">
            {summary.failedCount}
          </p>
        </div>
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>المبالغ المستردة</span>
            <RotateCcw className="h-4 w-4 text-amber-400" />
          </div>
          <p className="font-numeric mt-2 text-2xl font-bold text-amber-300">
            {summary.refundedTotal.toLocaleString("ar-SA")} ر.س
          </p>
        </div>
      </section>

      {/* Search & Status Filter */}
      <section className="grid grid-cols-1 gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 md:grid-cols-12">
        <div className="relative md:col-span-8">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم المعاملة (Transaction ID) أو اسم المستخدم..."
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white placeholder-[#9CA3AF]/60 focus:border-[#C8FF00] focus:outline-none"
          />
        </div>
        <div className="md:col-span-4">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | PaymentRecord["status"])
            }
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white focus:border-[#C8FF00] focus:outline-none"
          >
            <option value="all">كل حالات الدفع</option>
            <option value="succeeded">ناجحة</option>
            <option value="failed">فاشلة</option>
            <option value="refunded">مستردة</option>
            <option value="pending">معلقة</option>
          </select>
        </div>
      </section>

      {/* Payments Table */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] overflow-hidden">
        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#C8FF00]" />
          </div>
        ) : payments.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">
            لا توجد عمليات دفع مسجلة في قاعدة البيانات بعد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-white/10 bg-[#0E1117]/60 text-[#9CA3AF]">
                <tr>
                  <th className="px-4 py-3 font-semibold">رقم المعاملة</th>
                  <th className="px-4 py-3 font-semibold">المستخدم</th>
                  <th className="px-4 py-3 font-semibold">المبلغ</th>
                  <th className="px-4 py-3 font-semibold">الوسيلة</th>
                  <th className="px-4 py-3 font-semibold">الحالة</th>
                  <th className="px-4 py-3 font-semibold">التاريخ</th>
                  <th className="px-4 py-3 font-semibold">التفاصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {payments.map((pay) => {
                  const badge = STATUS_BADGE[pay.status];
                  return (
                    <tr key={pay.id} className="hover:bg-white/[0.02]">
                      <td className="font-numeric px-4 py-3 text-white">
                        {pay.transaction_id || pay.id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/users/${pay.user_id}`}
                          className="font-semibold text-white hover:text-[#C8FF00]"
                        >
                          {pay.user_display_name || pay.user_id.slice(0, 8)}
                        </Link>
                      </td>
                      <td className="font-numeric px-4 py-3 font-bold text-[#C8FF00]">
                        {Number(pay.amount).toLocaleString("ar-SA")}{" "}
                        {pay.currency}
                      </td>
                      <td className="px-4 py-3 text-[#9CA3AF]">
                        {pay.payment_method}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="font-numeric px-4 py-3 text-[#9CA3AF]">
                        {new Date(pay.created_at).toLocaleDateString("ar-SA")}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedPayment(pay)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-2.5 py-1.5 text-[11px] text-white hover:border-[#C8FF00]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          عرض
                        </button>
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
                onClick={() => void fetchPayments(page - 1)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => void fetchPayments(page + 1)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Detail Modal */}
      {selectedPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                تفاصيل المعاملة المالية
              </h3>
              <button
                type="button"
                onClick={() => setSelectedPayment(null)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0E1117] p-4">
              <p>
                <span className="text-[#9CA3AF]">المعرّف:</span>{" "}
                <span className="font-numeric text-white">
                  {selectedPayment.id}
                </span>
              </p>
              <p>
                <span className="text-[#9CA3AF]">مرجع العملية:</span>{" "}
                <span className="font-numeric text-white">
                  {selectedPayment.transaction_id || "—"}
                </span>
              </p>
              <p>
                <span className="text-[#9CA3AF]">المستخدم:</span>{" "}
                <span className="text-white">
                  {selectedPayment.user_display_name || selectedPayment.user_id}
                </span>
              </p>
              <p>
                <span className="text-[#9CA3AF]">المبلغ:</span>{" "}
                <span className="font-numeric font-bold text-[#C8FF00]">
                  {selectedPayment.amount} {selectedPayment.currency}
                </span>
              </p>
              <p>
                <span className="text-[#9CA3AF]">وسيلة الدفع:</span>{" "}
                <span className="text-white">
                  {selectedPayment.payment_method} (
                  {selectedPayment.payment_provider || "manual"})
                </span>
              </p>
              <p>
                <span className="text-[#9CA3AF]">التاريخ:</span>{" "}
                <span className="font-numeric text-white">
                  {new Date(selectedPayment.created_at).toLocaleString("ar-SA")}
                </span>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Record Verified Payment Modal */}
      {recordOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                توثيق دفعة بنكية / خارجية فعلية
              </h3>
              <button
                type="button"
                onClick={() => setRecordOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs text-[#9CA3AF]">المستخدم</label>
              <input
                type="search"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="ابحث بالاسم أو البريد..."
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
              <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-[#0E1117] p-1.5">
                {userOptions.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedUserId(u.id)}
                    className={`block w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-right text-xs ${
                      selectedUserId === u.id
                        ? "bg-[#C8FF00] font-bold text-[#0E1117]"
                        : "text-white hover:bg-white/5"
                    }`}
                  >
                    {u.display_name || "بدون اسم"} ({u.email || u.id.slice(0, 8)})
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  المبلغ
                </label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  العملة
                </label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                >
                  <option value="SAR">SAR (ر.س)</option>
                  <option value="USD">USD ($)</option>
                  <option value="AED">AED</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  وسيلة الدفع
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                >
                  <option value="bank_transfer">تحويل بنكي</option>
                  <option value="mada">مدى</option>
                  <option value="apple_pay">Apple Pay</option>
                  <option value="card">بطاقة ائتمان</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  الحالة
                </label>
                <select
                  value={paymentStatus}
                  onChange={(e) =>
                    setPaymentStatus(
                      e.target.value as
                        | "succeeded"
                        | "failed"
                        | "refunded"
                        | "pending"
                    )
                  }
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                >
                  <option value="succeeded">ناجحة</option>
                  <option value="pending">معلقة</option>
                  <option value="failed">فاشلة</option>
                  <option value="refunded">مستردة</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                رقم الحوالة / المرجع البنكي
              </label>
              <input
                type="text"
                value={transactionId}
                onChange={(e) => setTransactionId(e.target.value)}
                placeholder="مثال: BNK-2026-88412"
                className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            {confirmSave && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  سيتم تسجيل دفعة مالية حقيقية في تقارير الإيرادات برقم{" "}
                  <strong className="font-numeric">{transactionId}</strong>.
                </span>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveManualPayment}
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {confirmSave ? "تأكيد تسجيل الدفعة" : "متابعة"}
              </button>
              <button
                type="button"
                onClick={() => setRecordOpen(false)}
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
