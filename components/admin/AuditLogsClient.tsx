"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  History,
  Loader2,
  Lock,
  Search,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { AdminAuditLog } from "@/types/database";

export interface EnrichedAuditLog extends AdminAuditLog {
  admin_name: string | null;
}

interface AdminOption {
  id: string;
  display_name: string | null;
}

interface AuditLogsClientProps {
  initialLogs: EnrichedAuditLog[];
  initialTotal: number;
  adminOptions: AdminOption[];
}

const PAGE_SIZE = 20;

export function AuditLogsClient({
  initialLogs,
  initialTotal,
  adminOptions,
}: AuditLogsClientProps) {
  const [logs, setLogs] = useState<EnrichedAuditLog[]>(initialLogs);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);

  const [search, setSearch] = useState("");
  const [adminFilter, setAdminFilter] = useState("all");
  const [entityFilter, setEntityFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(false);

  const fetchLogs = useCallback(
    async (targetPage: number) => {
      setLoading(true);
      try {
        const supabase = createClient();
        let query = supabase
          .from("admin_audit_logs")
          .select("*", { count: "exact" })
          .order("created_at", { ascending: false });

        if (adminFilter !== "all") {
          query = query.eq("admin_id", adminFilter);
        }
        if (entityFilter !== "all") {
          query = query.eq("entity_type", entityFilter);
        }
        if (search.trim()) {
          const safe = search.trim().replaceAll(",", "");
          query = query.or(
            `action.ilike.%${safe}%,entity_id.ilike.%${safe}%`
          );
        }
        if (dateFrom) {
          query = query.gte("created_at", new Date(dateFrom).toISOString());
        }
        if (dateTo) {
          query = query.lte(
            "created_at",
            new Date(`${dateTo}T23:59:59.999Z`).toISOString()
          );
        }

        const from = (targetPage - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        const { data, count } = await query.range(from, to);

        const rows = (data ?? []) as AdminAuditLog[];
        const adminMap = new Map(
          adminOptions.map((a) => [a.id, a.display_name])
        );

        setLogs(
          rows.map((r) => ({
            ...r,
            admin_name: r.admin_id ? adminMap.get(r.admin_id) ?? null : null,
          }))
        );
        setTotal(count ?? 0);
        setPage(targetPage);
      } finally {
        setLoading(false);
      }
    },
    [adminFilter, adminOptions, dateFrom, dateTo, entityFilter, search]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchLogs(1);
    }, 300);
    return () => clearTimeout(t);
  }, [fetchLogs]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            سجل العمليات الإدارية (Audit Logs)
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            سجل تدقيق للقراءة فقط — لا يمكن تعديله أو حذفه من الواجهة الإدارية لضمان النزاهة.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#1A1F29] px-3 py-2 text-xs text-[#C8FF00]">
          <Lock className="h-3.5 w-3.5" />
          سجل غير قابل للتعديل ({total})
        </span>
      </div>

      {/* Filters */}
      <section className="grid grid-cols-1 gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بنوع العملية أو معرّف العنصر..."
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={adminFilter}
            onChange={(e) => setAdminFilter(e.target.value)}
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
          >
            <option value="all">كل المسؤولين</option>
            {adminOptions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.display_name || a.id.slice(0, 8)}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
          >
            <option value="all">كل الكيانات</option>
            <option value="profile">المستخدمون</option>
            <option value="subscription">الاشتراكات</option>
            <option value="payment">المدفوعات</option>
            <option value="coupon">الكوبونات</option>
            <option value="program">البرامج</option>
            <option value="workout">الجلسات</option>
            <option value="exercise">التمارين</option>
            <option value="notification">الإشعارات</option>
            <option value="chat_message">الدردشة</option>
            <option value="app_settings">CMS</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2 md:col-span-3">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="min-h-[42px] rounded-xl border border-white/15 bg-[#0E1117] px-2 text-[11px] text-white"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="min-h-[42px] rounded-xl border border-white/15 bg-[#0E1117] px-2 text-[11px] text-white"
          />
        </div>
      </section>

      {/* Logs List */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] overflow-hidden">
        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#C8FF00]" />
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#9CA3AF]">
            <History className="mx-auto mb-2 h-8 w-8 opacity-40" />
            لا توجد سجلات عمليات مطابقة حتى الآن.
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {logs.map((log) => (
              <div key={log.id} className="p-4 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-[#C8FF00]/15 px-2.5 py-0.5 font-bold text-[#C8FF00]">
                      {log.action}
                    </span>
                    <span className="rounded-lg bg-[#0E1117] px-2 py-0.5 text-[#9CA3AF]">
                      {log.entity_type}
                    </span>
                    {log.entity_id && (
                      <span className="font-numeric text-[11px] text-white/80">
                        #{log.entity_id.slice(0, 12)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
                    <span>
                      المسؤول: {log.admin_name || log.admin_id?.slice(0, 8) || "—"}
                    </span>
                    <span className="font-numeric">
                      • {new Date(log.created_at).toLocaleString("ar-SA")}
                    </span>
                  </div>
                </div>
                {(log.old_values || log.new_values) && (
                  <div
                    dir="ltr"
                    className="grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-[#0E1117] p-2.5 text-[11px] text-[#9CA3AF] md:grid-cols-2"
                  >
                    {log.old_values && (
                      <div className="truncate">
                        <span className="text-red-300">OLD:</span>{" "}
                        {JSON.stringify(log.old_values)}
                      </div>
                    )}
                    {log.new_values && (
                      <div className="truncate">
                        <span className="text-[#C8FF00]">NEW:</span>{" "}
                        {JSON.stringify(log.new_values)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-white/10 px-4 py-3 text-xs text-[#9CA3AF]">
            <span>
              صفحة <span className="font-numeric text-white">{page}</span> من{" "}
              <span className="font-numeric text-white">{totalPages}</span>
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => void fetchLogs(page - 1)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => void fetchLogs(page + 1)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0E1117] text-white disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
