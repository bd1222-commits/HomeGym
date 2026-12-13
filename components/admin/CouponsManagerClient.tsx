"use client";

import { useCallback, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Plus,
  Power,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Coupon } from "@/types/database";

interface CouponsManagerClientProps {
  initialCoupons: Coupon[];
  initialTotal: number;
}

const PAGE_SIZE = 20;

export function CouponsManagerClient({
  initialCoupons,
  initialTotal,
}: CouponsManagerClientProps) {
  const [coupons, setCoupons] = useState<Coupon[]>(initialCoupons);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<"all" | "active" | "expired">("all");
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">(
    "percentage"
  );
  const [discountValue, setDiscountValue] = useState("20");
  const [usageLimit, setUsageLimit] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<Coupon | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());

  const fetchCoupons = useCallback(
    async (
      targetPage: number,
      overrideFilter?: "all" | "active" | "expired"
    ) => {
      const activeFilter = overrideFilter ?? filter;
      setLoading(true);
      try {
        const supabase = createClient();
        const nowIso = new Date().toISOString();

        let query = supabase
          .from("coupons")
          .select("*", { count: "exact" })
          .order("created_at", { ascending: false });

        if (activeFilter === "active") {
          query = query
            .eq("is_active", true)
            .or(`expires_at.is.null,expires_at.gt.${nowIso}`);
        } else if (activeFilter === "expired") {
          query = query.or(`is_active.eq.false,expires_at.lte.${nowIso}`);
        }

        const from = (targetPage - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        const { data, count } = await query.range(from, to);

        setCoupons((data ?? []) as Coupon[]);
        setTotal(count ?? 0);
        setPage(targetPage);
      } finally {
        setLoading(false);
      }
    },
    [filter]
  );

  const openCreate = () => {
    setEditing(null);
    setCode("");
    setDiscountType("percentage");
    setDiscountValue("20");
    setUsageLimit("");
    setStartsAt("");
    setExpiresAt("");
    setIsActive(true);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (c: Coupon) => {
    setEditing(c);
    setCode(c.code);
    setDiscountType(c.discount_type);
    setDiscountValue(String(c.discount_value));
    setUsageLimit(c.usage_limit !== null ? String(c.usage_limit) : "");
    setStartsAt(c.starts_at ? c.starts_at.slice(0, 16) : "");
    setExpiresAt(c.expires_at ? c.expires_at.slice(0, 16) : "");
    setIsActive(c.is_active);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    const cleanCode = code.trim().toUpperCase();
    const numericDiscount = Number(discountValue);
    if (!cleanCode) {
      setErrorMsg("أدخل رمز الكوبون.");
      return;
    }
    if (!Number.isFinite(numericDiscount) || numericDiscount <= 0) {
      setErrorMsg("أدخل قيمة خصم أكبر من صفر.");
      return;
    }
    if (discountType === "percentage" && numericDiscount > 100) {
      setErrorMsg("نسبة الخصم لا تتجاوز 100%.");
      return;
    }
    const parsedLimit = usageLimit.trim() ? Number(usageLimit) : null;
    if (
      parsedLimit !== null &&
      (!Number.isInteger(parsedLimit) || parsedLimit <= 0)
    ) {
      setErrorMsg("حد الاستخدام يجب أن يكون عدداً صحيحاً موجباً.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const payload = {
        code: cleanCode,
        discount_type: discountType,
        discount_value: numericDiscount,
        usage_limit: parsedLimit,
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
        is_active: isActive,
        updated_at: new Date().toISOString(),
      };

      if (editing) {
        const { error } = await supabase
          .from("coupons")
          .update(payload)
          .eq("id", editing.id);
        if (error) throw error;

        await supabase.rpc("admin_write_audit_log", {
          p_action: "update_coupon",
          p_entity_type: "coupon",
          p_entity_id: editing.id,
          p_old_values: { code: editing.code, is_active: editing.is_active },
          p_new_values: payload,
        });
        setFeedback("تم تحديث الكوبون بنجاح.");
      } else {
        const { data: created, error } = await supabase
          .from("coupons")
          .insert(payload)
          .select("id")
          .single();
        if (error) throw error;

        await supabase.rpc("admin_write_audit_log", {
          p_action: "create_coupon",
          p_entity_type: "coupon",
          p_entity_id: created.id,
          p_old_values: null,
          p_new_values: payload,
        });
        setFeedback("تم إنشاء الكوبون بنجاح.");
      }

      setModalOpen(false);
      await fetchCoupons(page);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر حفظ الكوبون.");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: Coupon) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("coupons")
      .update({ is_active: !c.is_active, updated_at: new Date().toISOString() })
      .eq("id", c.id);
    if (!error) {
      await supabase.rpc("admin_write_audit_log", {
        p_action: c.is_active ? "disable_coupon" : "enable_coupon",
        p_entity_type: "coupon",
        p_entity_id: c.id,
        p_old_values: { is_active: c.is_active },
        p_new_values: { is_active: !c.is_active },
      });
      await fetchCoupons(page);
    }
  };

  const handleDelete = async (c: Coupon) => {
    const supabase = createClient();
    const { error } = await supabase.from("coupons").delete().eq("id", c.id);
    if (!error) {
      await supabase.rpc("admin_write_audit_log", {
        p_action: "delete_coupon",
        p_entity_type: "coupon",
        p_entity_id: c.id,
        p_old_values: { code: c.code },
        p_new_values: null,
      });
      setConfirmDelete(null);
      setFeedback("تم حذف الكوبون.");
      await fetchCoupons(1);
    }
  };

  const isExpiredOrExhausted = (c: Coupon) => {
    if (!c.is_active) return true;
    if (c.expires_at && new Date(c.expires_at).getTime() <= nowMs) {
      return true;
    }
    if (c.usage_limit !== null && c.used_count >= c.usage_limit) return true;
    return false;
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            إدارة كوبونات الخصم
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            إنشاء وتعديل أكواد الخصم مع فرض التحقق من تاريخ الصلاحية وحد الاستخدام على السيرفر.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
        >
          <Plus className="h-4 w-4" />
          إنشاء كوبون جديد
        </button>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          {feedback}
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "all", label: "الكل" },
          { key: "active", label: "النشطة فقط" },
          { key: "expired", label: "المنتهية / المعطلة" },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              const next = item.key as "all" | "active" | "expired";
              setFilter(next);
              void fetchCoupons(1, next);
            }}
            className={`min-h-[38px] cursor-pointer rounded-xl px-4 text-xs font-semibold transition ${
              filter === item.key
                ? "bg-[#C8FF00] text-[#0E1117]"
                : "border border-white/10 bg-[#1A1F29] text-[#9CA3AF] hover:text-white"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Coupons Table */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] overflow-hidden">
        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#C8FF00]" />
          </div>
        ) : coupons.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">
            لا توجد كوبونات في هذا التصنيف.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-white/10 bg-[#0E1117]/60 text-[#9CA3AF]">
                <tr>
                  <th className="px-4 py-3 font-semibold">الكود</th>
                  <th className="px-4 py-3 font-semibold">الخصم</th>
                  <th className="px-4 py-3 font-semibold">الاستخدام الفعلي</th>
                  <th className="px-4 py-3 font-semibold">فترة الصلاحية</th>
                  <th className="px-4 py-3 font-semibold">الحالة</th>
                  <th className="px-4 py-3 font-semibold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {coupons.map((c) => {
                  const inactive = isExpiredOrExhausted(c);
                  return (
                    <tr key={c.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <span className="font-numeric inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0E1117] px-2.5 py-1 font-bold text-[#C8FF00]">
                          <Tag className="h-3.5 w-3.5" />
                          {c.code}
                        </span>
                      </td>
                      <td className="font-numeric px-4 py-3 font-bold text-white">
                        {c.discount_type === "percentage"
                          ? `${c.discount_value}%`
                          : `${c.discount_value} ر.س`}
                      </td>
                      <td className="font-numeric px-4 py-3 text-white">
                        {c.used_count} / {c.usage_limit ?? "∞"}
                      </td>
                      <td className="font-numeric px-4 py-3 text-[11px] text-[#9CA3AF]">
                        <div>
                          من:{" "}
                          {c.starts_at
                            ? new Date(c.starts_at).toLocaleDateString("ar-SA")
                            : "فوراً"}
                        </div>
                        <div>
                          إلى:{" "}
                          {c.expires_at
                            ? new Date(c.expires_at).toLocaleDateString("ar-SA")
                            : "مفتوح"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {inactive ? (
                          <span className="inline-flex rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-bold text-red-300">
                            غير متاح
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#C8FF00]/30 bg-[#C8FF00]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#C8FF00]">
                            <CheckCircle2 className="h-3 w-3" />
                            نشط
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            title="تعديل"
                            className="cursor-pointer rounded-lg border border-white/15 bg-[#0E1117] p-1.5 text-white hover:border-[#C8FF00]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleActive(c)}
                            title={c.is_active ? "تعطيل" : "تفعيل"}
                            className="cursor-pointer rounded-lg border border-white/15 bg-[#0E1117] p-1.5 text-white hover:border-amber-400"
                          >
                            <Power className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(c)}
                            title="حذف"
                            className="cursor-pointer rounded-lg border border-red-500/30 bg-red-500/10 p-1.5 text-red-300 hover:bg-red-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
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
                disabled={page <= 1}
                onClick={() => void fetchCoupons(page - 1)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => void fetchCoupons(page + 1)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                {editing ? "تعديل الكوبون" : "إنشاء كوبون خصم"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                كود الخصم (أحرف إنجليزية وأرقام)
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="RAMADAN25"
                dir="ltr"
                className="font-numeric min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs uppercase text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  نوع الخصم
                </label>
                <select
                  value={discountType}
                  onChange={(e) =>
                    setDiscountType(e.target.value as "percentage" | "fixed")
                  }
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                >
                  <option value="percentage">نسبة مئوية (%)</option>
                  <option value="fixed">مبلغ ثابت (ر.س)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  قيمة الخصم
                </label>
                <input
                  type="number"
                  min={1}
                  max={discountType === "percentage" ? 100 : 10000}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="font-numeric min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                الحد الأقصى لعدد مرات الاستخدام (اتركه فارغاً لغير محدود)
              </label>
              <input
                type="number"
                min={1}
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                placeholder="مثال: 100"
                className="font-numeric min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  تاريخ البداية
                </label>
                <input
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-[11px] text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  تاريخ الانتهاء
                </label>
                <input
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-[11px] text-white"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-white">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-[#C8FF00]"
              />
              الكوبون مفعّل حالياً
            </label>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? "حفظ التعديلات" : "إنشاء الكوبون"}
              </button>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[42px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-red-500/30 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center gap-2 text-red-300">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-heading text-base font-bold text-white">
                تأكيد حذف الكوبون
              </h3>
            </div>
            <p className="text-xs text-[#9CA3AF]">
              هل أنت متأكد من حذف الكوبون{" "}
              <strong className="font-numeric text-white">
                {confirmDelete.code}
              </strong>{" "}
              نهائياً؟
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleDelete(confirmDelete)}
                className="min-h-[40px] flex-1 cursor-pointer rounded-xl bg-red-500 text-xs font-bold text-white"
              >
                نعم، حذف الكوبون
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-[40px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
              >
                تراجع
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
