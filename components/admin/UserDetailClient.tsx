"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Dumbbell,
  Flame,
  KeyRound,
  Loader2,
  Mail,
  Save,
  ShieldCheck,
  Zap,
} from "lucide-react";
import {
  LEVEL_LABELS,
  SAFETY_TAG_LABELS,
  TRACK_SHORT_LABELS,
} from "@/lib/onboarding";
import { getRankInfo } from "@/lib/ranks";
import { createClient } from "@/lib/supabase/client";
import type {
  AdminRole,
  FitnessLevel,
  SafetyTag,
  Track,
  TrainingDuration,
} from "@/types/database";

export interface UserDetailPayload {
  user: {
    id: string;
    display_name: string | null;
    email: string | null;
    track: Track | null;
    level: FitnessLevel | null;
    selected_duration_minutes?: TrainingDuration | null;
    active_program_id?: string | null;
    safety_tags?: SafetyTag[];
    current_day: number;
    current_streak: number;
    longest_streak: number;
    total_workouts: number;
    total_minutes: number;
    xp: number;
    is_pro: boolean;
    is_admin: boolean;
    admin_role: AdminRole | null;
    is_banned: boolean;
    banned_reason: string | null;
    banned_until: string | null;
    created_at: string;
    last_activity_at: string | null;
  };
  programs_catalog?: Array<{
    id: string;
    title: string;
    track: Track;
    level: FitnessLevel;
    duration_days: number;
    version: number;
    is_free: boolean;
  }>;
  active_enrollment?: {
    id: string;
    program_id: string;
    current_day: number;
    completed_days: number[];
    selected_duration_minutes: number;
    plan_version: number;
    status: string;
  } | null;
  subscriptions: Array<{
    id: string;
    plan_type: string;
    status: string;
    started_at: string;
    expires_at: string | null;
    grant_type: string;
    notes: string | null;
  }>;
  workout_logs: Array<{
    id: string;
    workout_id: string;
    workout_title: string | null;
    duration_minutes: number;
    xp_earned: number;
    completed_at: string;
  }>;
  achievements: Array<{
    code: string;
    title: string;
    description: string;
    xp_reward: number;
    earned_at: string;
  }>;
  activity_events: Array<{
    id: string;
    event_name: string;
    created_at: string;
  }>;
  bans: Array<{
    id: string;
    ban_type: string;
    reason: string;
    is_active: boolean;
    expires_at: string | null;
    created_at: string;
  }>;
}

const ALL_SAFETY_TAGS: SafetyTag[] = [
  "no_jumping",
  "knee_friendly",
  "back_friendly",
  "wrist_friendly",
];

export function UserDetailClient({
  initialDetail,
  callerRole,
  hasServiceRoleKey = false,
}: {
  initialDetail: UserDetailPayload;
  callerRole: AdminRole;
  hasServiceRoleKey?: boolean;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<UserDetailPayload>(initialDetail);
  const [displayName, setDisplayName] = useState(
    initialDetail.user.display_name ?? ""
  );
  const [track, setTrack] = useState<Track>(
    initialDetail.user.track ?? "muscle"
  );
  const [level, setLevel] = useState<FitnessLevel>(
    initialDetail.user.level ?? "beginner"
  );
  const [programId, setProgramId] = useState<string>(
    initialDetail.user.active_program_id ?? ""
  );
  const [durationMinutes, setDurationMinutes] = useState<TrainingDuration>(
    initialDetail.user.selected_duration_minutes === 40 ||
      initialDetail.user.selected_duration_minutes === 60
      ? initialDetail.user.selected_duration_minutes
      : 20
  );
  const [safetyTags, setSafetyTags] = useState<SafetyTag[]>(
    initialDetail.user.safety_tags ?? []
  );
  const [savingAccount, setSavingAccount] = useState(false);

  // Password management state
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sensitive Action Confirmation Modal
  const [confirmAction, setConfirmAction] = useState<{
    type:
      | "activate_pro"
      | "grant_free_pro"
      | "extend_pro"
      | "cancel_pro"
      | "ban_user"
      | "unban_user";
    title: string;
    description: string;
  } | null>(null);
  const [actionDays, setActionDays] = useState(30);
  const [actionPlan, setActionPlan] = useState("monthly");
  const [actionReason, setActionReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  const canManageSubs = callerRole === "super_admin";
  const u = detail.user;
  const rank = getRankInfo(u.xp);

  const refreshDetail = async () => {
    const supabase = createClient();
    const { data } = await supabase.rpc("admin_get_user_detail", {
      p_user_id: u.id,
    });
    if (data) {
      setDetail(data as UserDetailPayload);
    }
    router.refresh();
  };

  const handleSaveAccountAndPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    if (displayName.trim().length < 2) {
      setErrorMsg("يجب أن يكون الاسم الظاهر حرفين على الأقل.");
      return;
    }
    setSavingAccount(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc(
        "admin_update_user_account_and_plan",
        {
          p_user_id: u.id,
          p_display_name: displayName.trim(),
          p_track: track,
          p_level: level,
          p_program_id: programId || null,
          p_duration_minutes: durationMinutes,
          p_safety_tags: safetyTags,
        }
      );
      if (error) {
        setErrorMsg(error.message || "تعذّر حفظ بيانات الحساب والخطة.");
      } else {
        setFeedback(
          "تم حفظ بيانات الحساب والخطة والقيود مع الحفاظ على سجل التقدم التاريخي."
        );
        await refreshDetail();
      }
    } finally {
      setSavingAccount(false);
    }
  };

  const handlePasswordAction = async (mode: "set_password" | "send_reset") => {
    setFeedback(null);
    setErrorMsg(null);
    if (mode === "set_password" && newPassword.length < 8) {
      setErrorMsg("كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.");
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${u.id}/password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "set_password"
            ? { mode, newPassword }
            : { mode }
        ),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.error || "تعذّر تنفيذ عملية كلمة المرور.");
      } else {
        if (mode === "set_password") setNewPassword("");
        setFeedback(json.message || "تم تنفيذ العملية بنجاح.");
      }
    } catch {
      setErrorMsg("تعذّر الاتصال بالخادم لتنفيذ العملية.");
    } finally {
      setPasswordBusy(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setActionBusy(true);
    setErrorMsg(null);
    setFeedback(null);

    try {
      const supabase = createClient();
      if (
        confirmAction.type === "activate_pro" ||
        confirmAction.type === "grant_free_pro" ||
        confirmAction.type === "extend_pro" ||
        confirmAction.type === "cancel_pro"
      ) {
        const actionMap = {
          activate_pro: "activate",
          grant_free_pro: "grant_free",
          extend_pro: "extend",
          cancel_pro: "cancel",
        } as const;

        const { error } = await supabase.rpc("admin_manage_subscription", {
          p_user_id: u.id,
          p_action: actionMap[confirmAction.type],
          p_plan_type: actionPlan,
          p_days: actionDays,
          p_reason: actionReason.trim() || "تعديل من صفحة تفاصيل المستخدم",
          p_subscription_id: detail.subscriptions[0]?.id ?? null,
        });

        if (error) {
          setErrorMsg(error.message || "تعذّر تنفيذ إجراء الاشتراك.");
          setActionBusy(false);
          return;
        }
        setFeedback("تم تنفيذ إجراء الاشتراك وتسجيله في السجل الإداري.");
      } else if (confirmAction.type === "ban_user") {
        const { error } = await supabase.rpc("admin_manage_user_ban", {
          p_user_id: u.id,
          p_ban_type: "platform_ban",
          p_reason: actionReason.trim() || "حظر إداري",
          p_hours: null,
          p_unban: false,
        });
        if (error) {
          setErrorMsg("تعذّر حظر المستخدم.");
          setActionBusy(false);
          return;
        }
        setFeedback("تم حظر المستخدم بنجاح.");
      } else if (confirmAction.type === "unban_user") {
        const { error } = await supabase.rpc("admin_manage_user_ban", {
          p_user_id: u.id,
          p_ban_type: "platform_ban",
          p_reason: "رفع الحظر",
          p_hours: null,
          p_unban: true,
        });
        if (error) {
          setErrorMsg("تعذّر إلغاء الحظر.");
          setActionBusy(false);
          return;
        }
        setFeedback("تم إلغاء الحظر عن المستخدم.");
      }

      setConfirmAction(null);
      setActionReason("");
      await refreshDetail();
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/users"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs font-semibold text-white hover:border-[#C8FF00]/50"
          >
            <ArrowRight className="h-4 w-4" />
            <span>المستخدمون</span>
          </Link>
          <div>
            <h1 className="font-heading text-xl font-bold text-white">
              {u.display_name?.trim() || "حساب بدون لقب"}
            </h1>
            <p dir="ltr" className="text-right text-xs text-[#9CA3AF]">
              {u.email} • {u.id}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold ${
              u.is_pro
                ? "bg-[#C8FF00] text-[#0E1117]"
                : "border border-white/15 bg-[#1A1F29] text-[#9CA3AF]"
            }`}
          >
            <Crown className="h-3.5 w-3.5" />
            {u.is_pro ? "PRO مفعّل" : "خطة مجانية"}
          </span>
          {u.is_banned && (
            <span className="inline-flex items-center gap-1 rounded-xl bg-red-500/20 px-3 py-1.5 text-xs font-bold text-red-300">
              <Ban className="h-3.5 w-3.5" />
              محظور
            </span>
          )}
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 p-3.5 text-xs text-[#C8FF00]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Account Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4">
          <p className="text-xs text-[#9CA3AF]">الرتبة والنقاط</p>
          <p className="font-numeric mt-1 text-xl font-bold text-[#C8FF00]">
            {u.xp} XP
          </p>
          <p className="mt-0.5 text-[11px] text-white">{rank.title}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4">
          <p className="text-xs text-[#9CA3AF]">الشعلة الحالية / الأطول</p>
          <p className="font-numeric mt-1 inline-flex items-center gap-1.5 text-xl font-bold text-white">
            <Flame className="h-5 w-5 text-[#FF6B00]" />
            {u.current_streak} / {u.longest_streak}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4">
          <p className="text-xs text-[#9CA3AF]">إجمالي التمارين</p>
          <p className="font-numeric mt-1 text-xl font-bold text-white">
            {u.total_workouts} ({u.total_minutes} د)
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4">
          <p className="text-xs text-[#9CA3AF]">المسار والمستوى</p>
          <p className="mt-1 text-sm font-bold text-white">
            {u.track ? TRACK_SHORT_LABELS[u.track] : "غير محدد"} •{" "}
            {u.level ? LEVEL_LABELS[u.level] : "غير محدد"}
          </p>
        </div>
      </div>

      {/* Unified Section: إدارة الحساب والخطة */}
      <section className="space-y-4 rounded-3xl border border-[#C8FF00]/25 bg-[#1A1F29] p-5">
        <div className="border-b border-white/10 pb-3">
          <h2 className="font-heading text-lg font-extrabold text-white">
            إدارة الحساب والخطة
          </h2>
          <p className="mt-0.5 text-xs text-[#9CA3AF]">
            تعديل بيانات الملف الشخصي، الخطة التدريبية، المدة والقيود، اشتراك PRO، وإجراءات كلمة المرور من مكان واحد.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Account Info & Training Plan Form */}
          <form
            onSubmit={handleSaveAccountAndPlan}
            className="space-y-3.5 rounded-2xl border border-white/10 bg-[#0E1117] p-4"
          >
            <h3 className="font-heading text-sm font-bold text-[#C8FF00]">
              بيانات الحساب والخطة التدريبية
            </h3>

            <div className="space-y-1">
              <label className="block text-xs text-[#9CA3AF]">الاسم الظاهر</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white focus:border-[#C8FF00] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-xs text-[#9CA3AF]">الهدف</label>
                <select
                  value={track}
                  onChange={(e) => setTrack(e.target.value as Track)}
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-2.5 text-xs text-white"
                >
                  <option value="muscle">بناء العضلات</option>
                  <option value="fat_loss">خسارة الوزن</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs text-[#9CA3AF]">المستوى</label>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as FitnessLevel)}
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-2.5 text-xs text-white"
                >
                  <option value="beginner">مبتدئ</option>
                  <option value="intermediate">متوسط</option>
                  <option value="advanced">متقدم</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <label className="block text-xs text-[#9CA3AF]">
                  الخطة التدريبية الحالية
                </label>
                <select
                  value={programId}
                  onChange={(e) => setProgramId(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-2.5 text-xs text-white"
                >
                  <option value="">حسب المسار التلقائي</option>
                  {(detail.programs_catalog ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} (إصدار {p.version})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-[#9CA3AF]">
                  مدة التدريب
                </label>
                <select
                  value={durationMinutes}
                  onChange={(e) =>
                    setDurationMinutes(Number(e.target.value) as TrainingDuration)
                  }
                  className="font-numeric min-h-[42px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-2.5 text-xs text-white"
                >
                  <option value={20}>20 دقيقة (مبتدئ)</option>
                  <option value={40}>40 دقيقة (متوسط)</option>
                  <option value={60}>60 دقيقة (متقدم)</option>
                </select>
              </div>
            </div>

            {detail.active_enrollment && (
              <p className="font-numeric text-[11px] text-[#9CA3AF]">
                التقدم في الخطة الحالية: اليوم {detail.active_enrollment.current_day}{" "}
                • النسخة v{detail.active_enrollment.plan_version}
              </p>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs text-[#9CA3AF]">
                القيود الحركية للمستخدم
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_SAFETY_TAGS.map((tag) => {
                  const active = safetyTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setSafetyTags((prev) =>
                          active
                            ? prev.filter((t) => t !== tag)
                            : [...prev, tag]
                        )
                      }
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold ${
                        active
                          ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                          : "border-white/10 bg-[#1A1F29] text-[#9CA3AF]"
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      {SAFETY_TAG_LABELS[tag]}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingAccount}
              className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117] disabled:opacity-60"
            >
              {savingAccount ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>حفظ بيانات الحساب والخطة</span>
            </button>
          </form>

          {/* Subscription, Password Management & Account Ban Controls */}
          <div className="space-y-4">
            {/* Password Management */}
            {canManageSubs && (
              <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0E1117] p-4">
                <h3 className="font-heading flex items-center gap-1.5 text-sm font-bold text-white">
                  <KeyRound className="h-4 w-4 text-[#C8FF00]" />
                  <span>إدارة كلمة المرور (الخادم الآمن فقط)</span>
                </h3>
                <p className="text-[11px] text-[#9CA3AF]">
                  لا تُعرض كلمات المرور الحالية أو تُخزّن كنص صريح مطلقاً.
                </p>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="password"
                    dir="ltr"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="كلمة مرور جديدة (8+ أحرف)"
                    className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={passwordBusy || !hasServiceRoleKey}
                    onClick={() => void handlePasswordAction("set_password")}
                    className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#C8FF00] px-3.5 text-xs font-bold text-[#0E1117] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {passwordBusy && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>تغيير كلمة المرور</span>
                  </button>
                </div>

                {!hasServiceRoleKey && (
                  <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                    لتفعيل التغيير المباشر لكلمة المرور عبر Auth Admin API، أضف{" "}
                    <code dir="ltr">SUPABASE_SERVICE_ROLE_KEY</code> في ملف البيئة
                    بالخادم فقط (`.env.local`).
                  </p>
                )}

                <button
                  type="button"
                  disabled={passwordBusy || !u.email}
                  onClick={() => void handlePasswordAction("send_reset")}
                  className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-xs font-semibold text-white hover:border-[#C8FF00]/50 disabled:opacity-50"
                >
                  <Mail className="h-3.5 w-3.5 text-[#C8FF00]" />
                  <span>إرسال رابط إعادة تعيين كلمة المرور إلى البريد</span>
                </button>
              </section>
            )}

            {/* Subscription Status & Controls */}
            <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0E1117] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-heading text-sm font-bold text-white">
                  حالة اشتراك PRO والحظر الإداري
                </h3>
                <span className="text-[11px] text-[#9CA3AF]">
                  {detail.subscriptions[0]?.started_at
                    ? `تاريخ التفعيل: ${new Date(
                        detail.subscriptions[0].started_at
                      ).toLocaleDateString("ar-SA")}`
                    : "بدون سجل تفعيل"}
                </span>
              </div>

              {canManageSubs && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: "activate_pro",
                        title: "ترقية المستخدم إلى PRO",
                        description:
                          "سيتم تفعيل اشتراك PRO لهذا المستخدم وتسجيله في سجل الاشتراكات.",
                      })
                    }
                    className="min-h-[38px] cursor-pointer rounded-xl bg-[#C8FF00] px-3.5 text-xs font-bold text-[#0E1117]"
                  >
                    ترقية إلى PRO
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: "grant_free_pro",
                        title: "منح اشتراك مجاني إدارياً",
                        description:
                          "سيُمنح المستخدم صلاحية PRO مجانية لمدة محددة دون تسجيل عملية دفع مالية.",
                      })
                    }
                    className="min-h-[38px] cursor-pointer rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-3.5 text-xs font-bold text-[#C8FF00]"
                  >
                    منح PRO مجاني
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: "extend_pro",
                        title: "تمديد اشتراك المستخدم",
                        description: "أضف أياماً إضافية إلى تاريخ انتهاء الاشتراك.",
                      })
                    }
                    className="min-h-[38px] cursor-pointer rounded-xl border border-white/15 bg-[#1A1F29] px-3.5 text-xs font-semibold text-white"
                  >
                    تمديد الاشتراك
                  </button>
                  {u.is_pro && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          type: "cancel_pro",
                          title: "إلغاء اشتراك PRO",
                          description:
                            "هل أنت متأكد من إلغاء صلاحية PRO لهذا المستخدم فوراً؟",
                        })
                      }
                      className="min-h-[38px] cursor-pointer rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 text-xs font-semibold text-red-200"
                    >
                      إلغاء PRO
                    </button>
                  )}
                </div>
              )}

              <div className="border-t border-white/10 pt-3">
                {u.is_banned ? (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: "unban_user",
                        title: "إلغاء حظر المستخدم",
                        description: "سيتمكن المستخدم من استخدام المنصة مجدداً.",
                      })
                    }
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-3.5 text-xs font-bold text-[#C8FF00]"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>إلغاء حظر الحساب</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: "ban_user",
                        title: "حظر حساب المستخدم",
                        description:
                          "سيُمنع هذا المستخدم من إكمال التمارين والمشاركة في المجتمع.",
                      })
                    }
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 text-xs font-semibold text-red-200"
                  >
                    <Ban className="h-4 w-4" />
                    <span>حظر المستخدم</span>
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>
      </section>

      {/* Achievements + Workout Logs + Activity Logs */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h2 className="font-heading mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Award className="h-4 w-4 text-[#C8FF00]" />
            <span>الإنجازات والشارات ({detail.achievements.length})</span>
          </h2>
          {detail.achievements.length === 0 ? (
            <p className="text-xs text-[#9CA3AF]">لم يكتسب شارات بعد.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {detail.achievements.map((a) => (
                <li key={a.code} className="rounded-xl bg-[#0E1117] p-2.5">
                  <p className="font-bold text-white">{a.title}</p>
                  <p className="text-[11px] text-[#9CA3AF]">{a.description}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h2 className="font-heading mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Dumbbell className="h-4 w-4 text-[#C8FF00]" />
            <span>السجل التدريبي ({detail.workout_logs.length})</span>
          </h2>
          {detail.workout_logs.length === 0 ? (
            <p className="text-xs text-[#9CA3AF]">لا توجد جلسات مكتملة بعد.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {detail.workout_logs.slice(0, 8).map((l) => (
                <li
                  key={l.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[#0E1117] p-2.5"
                >
                  <div>
                    <p className="font-semibold text-white">
                      {l.workout_title ?? "جلسة تدريبية"}
                    </p>
                    <p className="text-[10px] text-[#9CA3AF]">
                      {new Date(l.completed_at).toLocaleDateString("ar-SA")}
                    </p>
                  </div>
                  <span className="font-numeric inline-flex items-center gap-1 font-bold text-[#C8FF00]">
                    <Zap className="h-3 w-3" />+{l.xp_earned}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h2 className="font-heading mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Calendar className="h-4 w-4 text-[#C8FF00]" />
            <span>سجل النشاط ({detail.activity_events.length})</span>
          </h2>
          {detail.activity_events.length === 0 ? (
            <p className="text-xs text-[#9CA3AF]">لا توجد أحداث مسجلة بعد.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {detail.activity_events.slice(0, 8).map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-center justify-between rounded-xl bg-[#0E1117] p-2.5"
                >
                  <span className="font-semibold text-white">
                    {ev.event_name}
                  </span>
                  <span className="font-numeric inline-flex items-center gap-1 text-[10px] text-[#9CA3AF]">
                    <Clock className="h-3 w-3" />
                    {new Date(ev.created_at).toLocaleDateString("ar-SA")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Confirmation Modal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-white/15 bg-[#1A1F29] p-6">
            <h3 className="font-heading text-lg font-bold text-white">
              {confirmAction.title}
            </h3>
            <p className="text-xs leading-relaxed text-[#9CA3AF]">
              {confirmAction.description}
            </p>

            {(confirmAction.type === "activate_pro" ||
              confirmAction.type === "grant_free_pro" ||
              confirmAction.type === "extend_pro") && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] text-[#9CA3AF]">
                    الباقة
                  </label>
                  <select
                    value={actionPlan}
                    onChange={(e) => setActionPlan(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                  >
                    <option value="monthly">شهري</option>
                    <option value="quarterly">ربع سنوي</option>
                    <option value="yearly">سنوي</option>
                    <option value="custom">مخصص</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] text-[#9CA3AF]">
                    المدة (أيام)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={actionDays}
                    onChange={(e) => setActionDays(Number(e.target.value))}
                    className="font-numeric min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-[11px] text-[#9CA3AF]">
                السبب / الملاحظة (يُسجّل في التدقيق)
              </label>
              <input
                type="text"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="اكتب سبب الإجراء..."
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void executeConfirmedAction()}
                className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C8FF00] text-xs font-bold text-[#0E1117] disabled:opacity-60"
              >
                {actionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>تأكيد التنفيذ</span>
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmAction(null)}
                className="min-h-[44px] cursor-pointer rounded-xl border border-white/15 bg-[#0E1117] text-xs font-semibold text-white"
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
