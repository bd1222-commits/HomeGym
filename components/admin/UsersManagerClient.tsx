"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  Loader2,
  Search,
  UserCheck,
  Zap,
} from "lucide-react";
import { getRankInfo } from "@/lib/ranks";
import { createClient } from "@/lib/supabase/client";

export interface AdminUserRow {
  id: string;
  display_name: string | null;
  email: string | null;
  track: string | null;
  level: string | null;
  current_day: number;
  current_streak: number;
  longest_streak: number;
  total_workouts: number;
  total_minutes: number;
  xp: number;
  is_pro: boolean;
  is_admin: boolean;
  admin_role: string | null;
  is_banned: boolean;
  created_at: string;
  last_activity_at: string | null;
}

interface UsersManagerClientProps {
  initialUsers: AdminUserRow[];
  initialTotal: number;
}

const PAGE_SIZE = 20;

export function UsersManagerClient({
  initialUsers,
  initialTotal,
}: UsersManagerClientProps) {
  const [users, setUsers] = useState<AdminUserRow[]>(initialUsers);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);

  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<"all" | "free" | "pro">("all");
  const [activityFilter, setActivityFilter] = useState<
    "all" | "active" | "inactive"
  >("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [loading, setLoading] = useState(false);

  const fetchUsers = useCallback(
    async (targetPage: number) => {
      setLoading(true);
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("admin_list_users", {
          p_search: search.trim() || null,
          p_plan: planFilter,
          p_activity: activityFilter,
          p_date_from: dateFrom ? new Date(dateFrom).toISOString() : null,
          p_date_to: dateTo
            ? new Date(`${dateTo}T23:59:59.999Z`).toISOString()
            : null,
          p_limit: PAGE_SIZE,
          p_offset: (targetPage - 1) * PAGE_SIZE,
        });

        if (!error && data) {
          const parsed = data as { total: number; users: AdminUserRow[] };
          setUsers(parsed.users ?? []);
          setTotal(parsed.total ?? 0);
          setPage(targetPage);
        }
      } finally {
        setLoading(false);
      }
    },
    [activityFilter, dateFrom, dateTo, planFilter, search]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchUsers(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchUsers]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            إدارة المستخدمين
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            إجمالي المطابقين للبحث:{" "}
            <span className="font-numeric font-bold text-[#C8FF00]">
              {total}
            </span>
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <section className="grid grid-cols-1 gap-3 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم، البريد، أو معرف الحساب..."
            className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white placeholder-[#9CA3AF]/60 focus:border-[#C8FF00] focus:outline-none"
          />
        </div>

        <div className="md:col-span-2">
          <select
            value={planFilter}
            onChange={(e) =>
              setPlanFilter(e.target.value as "all" | "free" | "pro")
            }
            className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white focus:border-[#C8FF00] focus:outline-none"
          >
            <option value="all">كل الباقات</option>
            <option value="pro">PRO فقط</option>
            <option value="free">Free فقط</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={activityFilter}
            onChange={(e) =>
              setActivityFilter(e.target.value as "all" | "active" | "inactive")
            }
            className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white focus:border-[#C8FF00] focus:outline-none"
          >
            <option value="all">كل النشاط</option>
            <option value="active">نشط (آخر 7 أيام)</option>
            <option value="inactive">غير نشط</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2 md:col-span-3">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="من تاريخ"
            className="min-h-[44px] rounded-xl border border-white/15 bg-[#0E1117] px-2 text-[11px] text-white focus:border-[#C8FF00] focus:outline-none"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="إلى تاريخ"
            className="min-h-[44px] rounded-xl border border-white/15 bg-[#0E1117] px-2 text-[11px] text-white focus:border-[#C8FF00] focus:outline-none"
          />
        </div>
      </section>

      {/* Users Table / Cards */}
      {loading ? (
        <div className="flex h-48 items-center justify-center rounded-3xl border border-white/10 bg-[#1A1F29]">
          <Loader2 className="h-6 w-6 animate-spin text-[#C8FF00]" />
        </div>
      ) : users.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/15 bg-[#1A1F29] p-8 text-center text-sm text-[#9CA3AF]">
          لا يوجد مستخدمون مطابقون للفلاتر الحالية.
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#1A1F29]">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-white/10 bg-[#0E1117]/70 text-[#9CA3AF]">
                <tr>
                  <th className="px-4 py-3.5 font-semibold">المستخدم</th>
                  <th className="px-4 py-3.5 font-semibold">الباقة والحالة</th>
                  <th className="px-4 py-3.5 font-semibold">المستوى و XP</th>
                  <th className="px-4 py-3.5 font-semibold">التمارين والشعلة</th>
                  <th className="px-4 py-3.5 font-semibold">آخر نشاط</th>
                  <th className="px-4 py-3.5 font-semibold">التفاصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {users.map((u) => {
                  const rank = getRankInfo(u.xp);
                  return (
                    <tr
                      key={u.id}
                      className="transition-colors hover:bg-white/[0.02]"
                    >
                      <td className="px-4 py-3.5">
                        <p className="font-heading text-sm font-bold text-white">
                          {u.display_name?.trim() || "مستخدم بدون لقب"}
                        </p>
                        <p dir="ltr" className="text-right text-[11px] text-[#9CA3AF]">
                          {u.email ?? u.id.slice(0, 8)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                              u.is_pro
                                ? "bg-[#C8FF00] text-[#0E1117]"
                                : "bg-[#0E1117] text-[#9CA3AF]"
                            }`}
                          >
                            {u.is_pro && <Crown className="h-3 w-3" />}
                            {u.is_pro ? "PRO" : "Free"}
                          </span>
                          {u.is_banned && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-300">
                              <Ban className="h-3 w-3" />
                              محظور
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-white">{rank.title}</p>
                        <p className="font-numeric inline-flex items-center gap-1 text-[11px] text-[#C8FF00]">
                          <Zap className="h-3 w-3" />
                          {u.xp} XP
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-numeric flex items-center gap-3">
                          <span className="text-white">
                            {u.total_workouts} تمرين
                          </span>
                          <span className="inline-flex items-center gap-1 text-white">
                            <Flame className="h-3.5 w-3.5 text-[#FF6B00]" />
                            {u.current_streak}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-[11px] text-[#9CA3AF]">
                        {u.last_activity_at
                          ? new Date(u.last_activity_at).toLocaleDateString(
                              "ar-SA"
                            )
                          : "لا يوجد"}
                      </td>
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/admin/users/${u.id}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs font-semibold text-[#C8FF00] hover:border-[#C8FF00]"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          <span>إدارة الحساب</span>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
        <span className="font-numeric">
          صفحة {page} من {totalPages}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => void fetchUsers(page - 1)}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-white disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
            <span>السابق</span>
          </button>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => void fetchUsers(page + 1)}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-white disabled:opacity-40"
          >
            <span>التالي</span>
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
