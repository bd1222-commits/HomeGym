"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Search,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { ADMIN_ROLE_LABELS, ADMIN_ROLE_LABELS_AR } from "@/lib/admin/roles";
import { createClient } from "@/lib/supabase/client";
import type { AdminRole } from "@/types/database";

export interface AdminMemberRow {
  id: string;
  display_name: string | null;
  email: string | null;
  admin_role: AdminRole | null;
  is_admin: boolean;
}

interface AdminsRbacClientProps {
  initialAdmins: AdminMemberRow[];
  currentUserId: string;
}

export function AdminsRbacClient({
  initialAdmins,
  currentUserId,
}: AdminsRbacClientProps) {
  const [admins, setAdmins] = useState<AdminMemberRow[]>(initialAdmins);
  const [searchTerm, setSearchTerm] = useState("");
  const [candidates, setCandidates] = useState<AdminMemberRow[]>([]);
  const [searching, setSearching] = useState(false);

  const [pendingChange, setPendingChange] = useState<{
    user: AdminMemberRow;
    newRole: AdminRole | null;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!searchTerm.trim()) {
        setCandidates([]);
        return;
      }
      setSearching(true);
      try {
        const supabase = createClient();
        const { data } = await supabase.rpc("admin_list_users", {
          p_search: searchTerm.trim(),
          p_plan: "all",
          p_activity: "all",
          p_date_from: null,
          p_date_to: null,
          p_limit: 10,
          p_offset: 0,
        });
        const list =
          (data as { users?: AdminMemberRow[] } | null)?.users ?? [];
        setCandidates(list);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const confirmRoleUpdate = async () => {
    if (!pendingChange) return;
    setSaving(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_set_role", {
        p_user_id: pendingChange.user.id,
        p_role: pendingChange.newRole,
      });
      if (error) throw error;

      const updatedUser: AdminMemberRow = {
        ...pendingChange.user,
        admin_role: pendingChange.newRole,
        is_admin: pendingChange.newRole !== null,
      };

      if (pendingChange.newRole === null) {
        setAdmins((prev) =>
          prev.filter((a) => a.id !== pendingChange.user.id)
        );
      } else {
        setAdmins((prev) => {
          const exists = prev.some((a) => a.id === updatedUser.id);
          return exists
            ? prev.map((a) => (a.id === updatedUser.id ? updatedUser : a))
            : [updatedUser, ...prev];
        });
      }

      setCandidates((prev) =>
        prev.map((c) => (c.id === updatedUser.id ? updatedUser : c))
      );
      setPendingChange(null);
      setFeedback("تم تحديث الدور الإداري وتطبيق الصلاحيات في السيرفر.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر تحديث الصلاحيات."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-white">
          الصلاحيات والمسؤولون (RBAC)
        </h1>
        <p className="mt-1 text-xs text-[#9CA3AF]">
          توزيع الأدوار بين المسؤول الرئيسي والمشرف ومدير المحتوى مع فرض الصلاحيات فعلياً في قاعدة البيانات والسيرفر.
        </p>
      </div>

      {/* Role Legend */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-3xl border border-[#C8FF00]/30 bg-[#1A1F29] p-4 space-y-1">
          <p className="font-heading text-sm font-bold text-[#C8FF00]">
            Super Admin — المسؤول الرئيسي
          </p>
          <p className="text-xs text-[#9CA3AF]">
            وصول كامل: المستخدمون، الاشتراكات، المدفوعات، المحتوى، الإشعارات، المسؤولون، وسجل العمليات.
          </p>
        </div>
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4 space-y-1">
          <p className="font-heading text-sm font-bold text-white">
            Moderator — المشرف
          </p>
          <p className="text-xs text-[#9CA3AF]">
            الإحصائيات، المستخدمون، إدارة المجتمع والبلاغات وحظر الدردشة فقط. لا يملك صلاحية المدفوعات أو المسؤولين.
          </p>
        </div>
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-4 space-y-1">
          <p className="font-heading text-sm font-bold text-white">
            Content Manager — مدير المحتوى
          </p>
          <p className="text-xs text-[#9CA3AF]">
            إدارة البرامج، الجلسات، التمارين، التحديات، ومحتوى CMS فقط. لا يملك صلاحية المستخدمين أو الاشتراكات.
          </p>
        </div>
      </section>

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

      {/* Current Admins */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 space-y-4">
        <h2 className="font-heading flex items-center gap-2 text-base font-bold text-white">
          <ShieldCheck className="h-4 w-4 text-[#C8FF00]" />
          المسؤولون الحاليون ({admins.length})
        </h2>

        <div className="space-y-2.5">
          {admins.map((admin) => {
            const role: AdminRole = admin.admin_role ?? "super_admin";
            const isSelf = admin.id === currentUserId;
            return (
              <div
                key={admin.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E1117] px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-bold text-white">
                    {admin.display_name || admin.email || admin.id}
                    {isSelf && (
                      <span className="mr-2 rounded bg-[#C8FF00]/15 px-2 py-0.5 text-[10px] text-[#C8FF00]">
                        أنت
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                    {admin.email || admin.id} •{" "}
                    <span className="text-[#C8FF00]">
                      {ADMIN_ROLE_LABELS[role]} ({ADMIN_ROLE_LABELS_AR[role]})
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={role}
                    onChange={(e) =>
                      setPendingChange({
                        user: admin,
                        newRole: e.target.value as AdminRole,
                      })
                    }
                    className="min-h-[36px] rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
                  >
                    <option value="super_admin">Super Admin</option>
                    <option value="moderator">Moderator</option>
                    <option value="content_manager">Content Manager</option>
                  </select>
                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingChange({ user: admin, newRole: null })
                      }
                      className="cursor-pointer rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-[11px] text-red-300"
                    >
                      سحب الصلاحية
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Grant Role to Existing User */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 space-y-4">
        <h2 className="font-heading flex items-center gap-2 text-base font-bold text-white">
          <UserPlus className="h-4 w-4 text-[#C8FF00]" />
          ترقية مستخدم مسجل إلى مسؤول
        </h2>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ابحث بالاسم أو البريد الإلكتروني لإسناد دور إداري..."
            className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] pr-10 pl-3 text-xs text-white"
          />
        </div>

        {searching ? (
          <Loader2 className="h-5 w-5 animate-spin text-[#C8FF00]" />
        ) : (
          candidates.length > 0 && (
            <div className="space-y-2">
              {candidates.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0E1117] px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-white">
                      {u.display_name || "بدون اسم"}
                    </p>
                    <p className="text-[11px] text-[#9CA3AF]">
                      {u.email || u.id}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      ["super_admin", "moderator", "content_manager"] as const
                    ).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() =>
                          setPendingChange({ user: u, newRole: r })
                        }
                        className="cursor-pointer rounded-lg border border-white/15 bg-[#1A1F29] px-2.5 py-1.5 text-[11px] text-white hover:border-[#C8FF00]"
                      >
                        تعيين {ADMIN_ROLE_LABELS[r]}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </section>

      {/* Confirm Role Change Modal */}
      {pendingChange && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-amber-500/30 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center gap-2 text-amber-300">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-heading text-base font-bold text-white">
                تأكيد تغيير الصلاحية الإدارية
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-[#9CA3AF]">
              هل أنت متأكد من{" "}
              {pendingChange.newRole
                ? `تعيين (${ADMIN_ROLE_LABELS_AR[pendingChange.newRole]}) للحساب`
                : "سحب جميع الصلاحيات الإدارية من الحساب"}{" "}
              <strong className="text-white">
                {pendingChange.user.display_name || pendingChange.user.email}
              </strong>
              ؟
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void confirmRoleUpdate()}
                className="flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                تأكيد التحديث
              </button>
              <button
                type="button"
                onClick={() => setPendingChange(null)}
                className="min-h-[40px] cursor-pointer rounded-xl border border-white/15 px-4 text-xs text-[#9CA3AF]"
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
