"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  EyeOff,
  Loader2,
  Plus,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Challenge } from "@/types/database";

interface ChallengesManagerClientProps {
  initialChallenges: Challenge[];
  participantCounts: Record<string, number>;
}

const CHALLENGE_TYPES: Record<Challenge["challenge_type"], string> = {
  workouts_count: "عدد التمارين المكتملة",
  streak_days: "سلسلة الأيام المتتالية",
  weekly_consistency: "الالتزام الأسبوعي",
  program_completion: "إكمال برنامج تدريبي",
};

const ELIGIBILITY_LABELS: Record<Challenge["eligibility"], string> = {
  all: "الجميع",
  pro_only: "مشتركو PRO فقط",
  free_only: "أعضاء Free فقط",
};

export function ChallengesManagerClient({
  initialChallenges,
  participantCounts,
}: ChallengesManagerClientProps) {
  const [challenges, setChallenges] = useState<Challenge[]>(initialChallenges);
  const [counts, setCounts] =
    useState<Record<string, number>>(participantCounts);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Challenge | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [challengeType, setChallengeType] =
    useState<Challenge["challenge_type"]>("workouts_count");
  const [targetValue, setTargetValue] = useState("20");
  const [rewardXp, setRewardXp] = useState("300");
  const [rewardLabel, setRewardLabel] = useState("");
  const [eligibility, setEligibility] =
    useState<Challenge["eligibility"]>("all");
  const [startsAt, setStartsAt] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [endsAt, setEndsAt] = useState(() =>
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16)
  );
  const [isPublished, setIsPublished] = useState(true);

  const [deleteTarget, setDeleteTarget] = useState<Challenge | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setTitle("");
    setDescription("");
    setChallengeType("workouts_count");
    setTargetValue("20");
    setRewardXp("300");
    setRewardLabel("");
    setEligibility("all");
    setStartsAt(new Date().toISOString().slice(0, 16));
    setEndsAt(
      new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 16)
    );
    setIsPublished(true);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (c: Challenge) => {
    setEditing(c);
    setTitle(c.title);
    setDescription(c.description ?? "");
    setChallengeType(c.challenge_type);
    setTargetValue(String(c.target_value));
    setRewardXp(String(c.reward_xp));
    setRewardLabel(c.reward_label ?? "");
    setEligibility(c.eligibility);
    setStartsAt(c.starts_at.slice(0, 16));
    setEndsAt(c.ends_at.slice(0, 16));
    setIsPublished(c.is_published);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    if (!title.trim()) {
      setErrorMsg("أدخل عنوان التحدي.");
      return;
    }
    const target = Math.max(1, Number(targetValue) || 1);
    const reward = Math.max(0, Number(rewardXp) || 0);
    if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      setErrorMsg("يجب أن يكون تاريخ النهاية بعد تاريخ البداية.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        challenge_type: challengeType,
        target_value: target,
        reward_xp: reward,
        reward_label: rewardLabel.trim() || null,
        eligibility,
        starts_at: new Date(startsAt).toISOString(),
        ends_at: new Date(endsAt).toISOString(),
        is_published: isPublished,
      };

      if (editing) {
        const { data, error } = await supabase
          .from("challenges")
          .update(payload)
          .eq("id", editing.id)
          .select("*")
          .single();
        if (error) throw error;
        const updated = data as Challenge;
        setChallenges((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        await supabase.rpc("admin_write_audit_log", {
          p_action: "update_challenge",
          p_entity_type: "challenge",
          p_entity_id: updated.id,
          p_old_values: { title: editing.title },
          p_new_values: payload,
        });
        setFeedback("تم تحديث التحدي.");
      } else {
        const { data, error } = await supabase
          .from("challenges")
          .insert(payload)
          .select("*")
          .single();
        if (error) throw error;
        const created = data as Challenge;
        setChallenges((prev) => [created, ...prev]);
        await supabase.rpc("admin_write_audit_log", {
          p_action: "create_challenge",
          p_entity_type: "challenge",
          p_entity_id: created.id,
          p_old_values: null,
          p_new_values: payload,
        });
        setFeedback("تم إنشاء التحدي الشهري بنجاح.");
      }
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر حفظ التحدي.");
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (c: Challenge) => {
    const supabase = createClient();
    const next = !c.is_published;
    const { error } = await supabase
      .from("challenges")
      .update({ is_published: next })
      .eq("id", c.id);
    if (!error) {
      setChallenges((prev) =>
        prev.map((item) =>
          item.id === c.id ? { ...item, is_published: next } : item
        )
      );
      await supabase.rpc("admin_write_audit_log", {
        p_action: next ? "publish_challenge" : "unpublish_challenge",
        p_entity_type: "challenge",
        p_entity_id: c.id,
        p_old_values: { is_published: c.is_published },
        p_new_values: { is_published: next },
      });
    }
  };

  const handleDelete = async (c: Challenge) => {
    const supabase = createClient();
    const { error } = await supabase.from("challenges").delete().eq("id", c.id);
    if (!error) {
      setChallenges((prev) => prev.filter((item) => item.id !== c.id));
      const next = { ...counts };
      delete next[c.id];
      setCounts(next);
      await supabase.rpc("admin_write_audit_log", {
        p_action: "delete_challenge",
        p_entity_type: "challenge",
        p_entity_id: c.id,
        p_old_values: { title: c.title },
        p_new_values: null,
      });
      setDeleteTarget(null);
      setFeedback("تم حذف التحدي.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            إدارة التحديات الشهرية
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            تُحتسب المكافآت وتُصرف للمستخدمين حصرياً بعد التحقق على السيرفر عبر RPC.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 text-xs font-bold text-[#0E1117]"
        >
          <Plus className="h-4 w-4" />
          إنشاء تحدٍ جديد
        </button>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          {feedback}
        </div>
      )}

      {challenges.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-10 text-center text-sm text-[#9CA3AF]">
          <Trophy className="mx-auto mb-2 h-8 w-8 opacity-40" />
          لا توجد تحديات شهرية مضافة بعد. أنشئ أول تحدٍ ليظهر للمستخدمين.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {challenges.map((c) => (
            <div
              key={c.id}
              className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#1A1F29] p-5"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      c.is_published
                        ? "bg-[#C8FF00]/15 text-[#C8FF00]"
                        : "bg-white/10 text-[#9CA3AF]"
                    }`}
                  >
                    {c.is_published ? "منشور" : "مسودة"}
                  </span>
                  <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] text-[#9CA3AF]">
                    {ELIGIBILITY_LABELS[c.eligibility]}
                  </span>
                </div>

                <h3 className="font-heading mt-3 text-lg font-bold text-white">
                  {c.title}
                </h3>
                {c.description && (
                  <p className="mt-1 text-xs text-[#9CA3AF]">{c.description}</p>
                )}

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-xs">
                  <div>
                    <p className="text-[11px] text-[#9CA3AF]">الهدف</p>
                    <p className="font-numeric font-bold text-white">
                      {c.target_value} ({CHALLENGE_TYPES[c.challenge_type]})
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#9CA3AF]">المكافأة</p>
                    <p className="font-numeric font-bold text-[#C8FF00]">
                      +{c.reward_xp} XP
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#9CA3AF]">المشاركون</p>
                    <p className="font-numeric font-bold text-white">
                      {counts[c.id] ?? 0}
                    </p>
                  </div>
                </div>

                <p className="font-numeric mt-2 text-[11px] text-[#9CA3AF]">
                  من {new Date(c.starts_at).toLocaleDateString("ar-SA")} إلى{" "}
                  {new Date(c.ends_at).toLocaleDateString("ar-SA")}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-3 py-1.5 text-xs text-white hover:border-[#C8FF00]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={() => void togglePublish(c)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#0E1117] px-3 py-1.5 text-xs text-white hover:border-[#C8FF00]"
                >
                  {c.is_published ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> إخفاء
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> نشر
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(c)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  حذف
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-white">
                {editing ? "تعديل التحدي" : "إنشاء تحدٍ شهري جديد"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">
                اسم التحدي
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: تحدي إكمال 20 تمريناً خلال الشهر"
                className="min-h-[42px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#9CA3AF]">الوصف</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0E1117] p-3 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  نوع التحدي
                </label>
                <select
                  value={challengeType}
                  onChange={(e) =>
                    setChallengeType(
                      e.target.value as Challenge["challenge_type"]
                    )
                  }
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                >
                  <option value="workouts_count">عدد التمارين المكتملة</option>
                  <option value="streak_days">سلسلة أيام متتالية</option>
                  <option value="weekly_consistency">الالتزام الأسبوعي</option>
                  <option value="program_completion">إكمال برنامج</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  شروط المشاركة
                </label>
                <select
                  value={eligibility}
                  onChange={(e) =>
                    setEligibility(e.target.value as Challenge["eligibility"])
                  }
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                >
                  <option value="all">جميع المستخدمين</option>
                  <option value="pro_only">مشتركو PRO فقط</option>
                  <option value="free_only">أعضاء Free فقط</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  الهدف الرقمي
                </label>
                <input
                  type="number"
                  min={1}
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  مكافأة XP
                </label>
                <input
                  type="number"
                  min={0}
                  value={rewardXp}
                  onChange={(e) => setRewardXp(e.target.value)}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9CA3AF]">
                  وصف المكافأة
                </label>
                <input
                  type="text"
                  value={rewardLabel}
                  onChange={(e) => setRewardLabel(e.target.value)}
                  placeholder="شارة الصمود"
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-xs text-white"
                />
              </div>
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
                  تاريخ النهاية
                </label>
                <input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="font-numeric min-h-[40px] w-full rounded-xl border border-white/15 bg-[#0E1117] px-2 text-[11px] text-white"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-white">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="h-4 w-4 accent-[#C8FF00]"
              />
              نشر التحدي للمستخدمين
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
                {editing ? "حفظ التعديلات" : "نشر التحدي"}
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

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-red-500/30 bg-[#1A1F29] p-5 space-y-4">
            <div className="flex items-center gap-2 text-red-300">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-heading text-base font-bold text-white">
                تأكيد حذف التحدي
              </h3>
            </div>
            <p className="text-xs text-[#9CA3AF]">
              هل أنت متأكد من حذف تحدي{" "}
              <strong className="text-white">{deleteTarget.title}</strong>؟
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleDelete(deleteTarget)}
                className="min-h-[40px] flex-1 cursor-pointer rounded-xl bg-red-500 text-xs font-bold text-white"
              >
                حذف نهائياً
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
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
