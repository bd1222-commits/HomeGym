"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Save,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { translateAuthError } from "@/lib/auth-errors";
import {
  LEVEL_LABELS,
  SAFETY_TAG_LABELS,
  TRACK_SHORT_LABELS,
} from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import {
  getDurationForLevel,
  normalizeTrainingDuration,
} from "@/lib/training/constants";
import type {
  FitnessLevel,
  Profile,
  SafetyTag,
  Track,
  TrainingDuration,
} from "@/types/database";

interface ProfileAccountClientProps {
  profile: Profile;
  userEmail?: string | null;
}

const SAFETY_OPTIONS: SafetyTag[] = [
  "no_jumping",
  "knee_friendly",
  "back_friendly",
  "wrist_friendly",
];
const TRAINING_DURATION_VALUES = [20, 40, 60] as const;

export function ProfileAccountClient({
  profile,
  userEmail,
}: ProfileAccountClientProps) {
  const router = useRouter();

  const initialDuration = normalizeTrainingDuration(
    profile.selected_duration_minutes,
    profile.level
  );

  // Live summary state reflected immediately on save
  const [summary, setSummary] = useState({
    displayName: profile.display_name?.trim() || "بطل Home Gym",
    track: (profile.track ?? "muscle") as Track,
    level: (profile.level ?? "beginner") as FitnessLevel,
    duration: initialDuration,
    safetyTags: Array.isArray(profile.safety_tags) ? profile.safety_tags : [],
  });

  // Settings Modal State
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [track, setTrack] = useState<Track>(profile.track ?? "muscle");
  const [level, setLevel] = useState<FitnessLevel>(profile.level ?? "beginner");
  const [selectedDuration, setSelectedDuration] =
    useState<TrainingDuration>(initialDuration);
  const [safetyTags, setSafetyTags] = useState<SafetyTag[]>(
    Array.isArray(profile.safety_tags) ? profile.safety_tags : []
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  // Password Modal State
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Global Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const openSettingsModal = () => {
    setDisplayName(summary.displayName);
    setTrack(summary.track);
    setLevel(summary.level);
    setSelectedDuration(summary.duration);
    setSafetyTags(summary.safetyTags);
    setSettingsError(null);
    setSettingsOpen(true);
  };

  const openPasswordModal = () => {
    setNewPassword("");
    setConfirmPassword("");
    setShowPass(false);
    setPasswordError(null);
    setPasswordOpen(true);
  };

  const toggleSafetyTag = (tag: SafetyTag) => {
    setSafetyTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError(null);

    const trimmedName = displayName.trim();
    if (trimmedName.length < 2) {
      setSettingsError("يرجى إدخال لقب لا يقل عن حرفين.");
      return;
    }

    setSavingSettings(true);
    try {
      const supabase = createClient();

      // Match corresponding v2 plan ID in programs table cleanly
      const { data: matchedProgram } = await supabase
        .from("programs")
        .select("id")
        .eq("track", track)
        .eq("level", level)
        .eq("is_published", true)
        .limit(1)
        .maybeSingle();

      const updatePayload: Record<string, unknown> = {
        display_name: trimmedName.slice(0, 40),
        track,
        level,
        daily_minutes: selectedDuration,
        selected_duration_minutes: selectedDuration,
        safety_tags: safetyTags,
      };
      if (matchedProgram?.id) {
        updatePayload.active_program_id = matchedProgram.id;
      }

      const { error } = await supabase
        .from("profiles")
        .update(updatePayload)
        .eq("id", profile.id);

      if (error) {
        setSettingsError("تعذّر حفظ التغييرات. حاول مرة أخرى.");
        setSavingSettings(false);
        return;
      }

      setSummary({
        displayName: trimmedName.slice(0, 40),
        track,
        level,
        duration: selectedDuration,
        safetyTags: [...safetyTags],
      });
      setSavingSettings(false);
      setSettingsOpen(false);
      setToastMsg("تم حفظ تعديلات الحساب والخطة بنجاح.");
      router.refresh();
    } catch {
      setSettingsError("حدث خطأ أثناء الحفظ. تحقق من اتصالك.");
      setSavingSettings(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (newPassword.length < 8) {
      setPasswordError("يجب أن تتكون كلمة السر الجديدة من 8 أحرف على الأقل.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("كلمة السر الجديدة وتأكيدها غير متطابقتين.");
      return;
    }

    setSavingPassword(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        setPasswordError(translateAuthError(error.message));
        setSavingPassword(false);
        return;
      }

      setSavingPassword(false);
      setPasswordOpen(false);
      setNewPassword("");
      setConfirmPassword("");
      setToastMsg("تم تحديث كلمة السر بنجاح.");
    } catch {
      setPasswordError("تعذّر الاتصال بالخادم لتحديث كلمة السر.");
      setSavingPassword(false);
    }
  };

  return (
    <>
      {toastMsg && (
        <div
          role="status"
          className="fixed inset-x-4 top-4 z-50 mx-auto flex max-w-md items-center gap-2.5 rounded-2xl border border-[#C8FF00]/50 bg-[#1A1F29] px-4 py-3 text-xs font-bold text-[#C8FF00] shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Account & Plan Summary Card + Modal Trigger Buttons */}
      <section className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-heading text-base font-bold text-white">
              الحساب والخطة التدريبية
            </h2>
            {userEmail && (
              <p className="text-[11px] text-[#9CA3AF]" dir="ltr">
                {userEmail}
              </p>
            )}
          </div>
          <span className="font-numeric inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0E1117] px-2.5 py-1 text-[11px] font-bold text-[#C8FF00]">
            <Clock className="h-3 w-3" />
            {summary.duration} دقيقة
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-[#0E1117] p-3 text-center">
          <div>
            <p className="text-[10px] text-[#9CA3AF]">اللقب</p>
            <p className="mt-0.5 truncate text-xs font-bold text-white">
              {summary.displayName}
            </p>
          </div>
          <div className="border-x border-white/10 px-1">
            <p className="text-[10px] text-[#9CA3AF]">المسار</p>
            <p className="mt-0.5 truncate text-xs font-bold text-[#C8FF00]">
              {TRACK_SHORT_LABELS[summary.track]}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-[#9CA3AF]">المستوى</p>
            <p className="mt-0.5 truncate text-xs font-bold text-white">
              {LEVEL_LABELS[summary.level]}
            </p>
          </div>
        </div>

        {summary.safetyTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {summary.safetyTags.map((tag) => (
              <span
                key={tag}
                className="rounded-lg border border-white/10 bg-[#0E1117] px-2.5 py-1 text-[10px] font-medium text-[#9CA3AF]"
              >
                {SAFETY_TAG_LABELS[tag]}
              </span>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
          <button
            type="button"
            onClick={openSettingsModal}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-4 py-2.5 text-xs font-bold text-[#0E1117] transition active:scale-[0.98]"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>تعديل إعدادات الحساب والخطة</span>
          </button>

          <button
            type="button"
            onClick={openPasswordModal}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#0E1117] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-[#C8FF00]/50 active:scale-[0.98]"
          >
            <KeyRound className="h-4 w-4 text-[#C8FF00]" />
            <span>تغيير كلمة السر</span>
          </button>
        </div>
      </section>

      {/* Edit Account & Plan Modal */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="تعديل إعدادات الحساب والخطة"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/15 bg-[#1A1F29] p-5 shadow-2xl sm:rounded-3xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-heading text-base font-extrabold text-white">
                تعديل إعدادات الحساب والخطة
              </h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/5 hover:text-white"
                aria-label="إغلاق"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              {/* Display Name */}
              <div className="space-y-1.5">
                <label
                  htmlFor="modal-display-name"
                  className="block text-xs font-medium text-white"
                >
                  اللقب في التصنيف والدردشة
                </label>
                <input
                  id="modal-display-name"
                  type="text"
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="min-h-[46px] w-full rounded-2xl border border-white/15 bg-[#0E1117] px-4 text-sm text-white focus:border-[#C8FF00] focus:outline-none"
                />
              </div>

              {/* Track */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-white">المسار الأساسي</p>
                <div className="grid grid-cols-2 gap-2">
                  {(["muscle", "fat_loss"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setTrack(option)}
                      className={`min-h-[44px] cursor-pointer rounded-2xl border px-3 text-xs font-semibold transition-all ${
                        track === option
                          ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                          : "border-white/10 bg-[#0E1117] text-[#9CA3AF]"
                      }`}
                    >
                      {TRACK_SHORT_LABELS[option]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Level */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-white">المستوى الرياضي</p>
                <div className="grid grid-cols-3 gap-2">
                  {(["beginner", "intermediate", "advanced"] as const).map(
                    (option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          setLevel(option);
                          setSelectedDuration(getDurationForLevel(option));
                        }}
                        className={`min-h-[42px] cursor-pointer rounded-2xl border px-2 text-xs font-semibold transition-all ${
                          level === option
                            ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                            : "border-white/10 bg-[#0E1117] text-[#9CA3AF]"
                        }`}
                      >
                        {LEVEL_LABELS[option]}
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Session Duration */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-white">
                  مدة الجلسة المفضلة
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {TRAINING_DURATION_VALUES.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setSelectedDuration(mins)}
                      className={`font-numeric min-h-[42px] cursor-pointer rounded-2xl border px-2 text-xs font-bold transition-all ${
                        selectedDuration === mins
                          ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                          : "border-white/10 bg-[#0E1117] text-[#9CA3AF]"
                      }`}
                    >
                      {mins} دقيقة
                    </button>
                  ))}
                </div>
              </div>

              {/* Safety Tags */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-white">
                  مراعاة الأمان والمفاصل
                </p>
                <div className="space-y-1.5">
                  {SAFETY_OPTIONS.map((tag) => {
                    const active = safetyTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleSafetyTag(tag)}
                        className={`flex min-h-[42px] w-full cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2 text-xs font-medium transition-all ${
                          active
                            ? "border-[#C8FF00] bg-[#C8FF00]/10 text-white"
                            : "border-white/10 bg-[#0E1117] text-[#9CA3AF]"
                        }`}
                      >
                        <span>{SAFETY_TAG_LABELS[tag]}</span>
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                            active
                              ? "border-[#C8FF00] bg-[#C8FF00] text-[#0E1117]"
                              : "border-white/20"
                          }`}
                        >
                          {active && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {settingsError && (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {settingsError}
                </p>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-4 text-sm font-bold text-[#0E1117] transition active:scale-[0.98] disabled:opacity-60"
                >
                  {savingSettings ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>حفظ التعديلات</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="min-h-[48px] cursor-pointer rounded-2xl border border-white/15 bg-[#0E1117] px-4 text-xs font-semibold text-[#9CA3AF] hover:text-white"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {passwordOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="تغيير كلمة السر"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-white/15 bg-[#1A1F29] p-5 shadow-2xl sm:rounded-3xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#C8FF00]" />
                <h3 className="font-heading text-base font-extrabold text-white">
                  تغيير كلمة السر
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPasswordOpen(false)}
                className="rounded-xl p-1.5 text-[#9CA3AF] hover:bg-white/5 hover:text-white"
                aria-label="إغلاق"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSavePassword} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="new-password-input"
                  className="block text-xs font-medium text-white"
                >
                  كلمة السر الجديدة (8 أحرف على الأقل)
                </label>
                <div className="relative">
                  <input
                    id="new-password-input"
                    type={showPass ? "text" : "password"}
                    dir="ltr"
                    minLength={8}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="min-h-[46px] w-full rounded-2xl border border-white/15 bg-[#0E1117] pr-4 pl-11 text-sm text-white focus:border-[#C8FF00] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((p) => !p)}
                    className="absolute inset-y-0 left-3 flex items-center text-[#9CA3AF] hover:text-white"
                    aria-label={showPass ? "إخفاء كلمة السر" : "إظهار كلمة السر"}
                  >
                    {showPass ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="confirm-password-input"
                  className="block text-xs font-medium text-white"
                >
                  تأكيد كلمة السر الجديدة
                </label>
                <input
                  id="confirm-password-input"
                  type={showPass ? "text" : "password"}
                  dir="ltr"
                  minLength={8}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="min-h-[46px] w-full rounded-2xl border border-white/15 bg-[#0E1117] px-4 text-sm text-white focus:border-[#C8FF00] focus:outline-none"
                />
              </div>

              {passwordError && (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {passwordError}
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-4 text-sm font-bold text-[#0E1117] transition active:scale-[0.98] disabled:opacity-60"
                >
                  {savingPassword ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  <span>تحديث كلمة السر</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPasswordOpen(false)}
                  className="min-h-[48px] cursor-pointer rounded-2xl border border-white/15 bg-[#0E1117] px-4 text-xs font-semibold text-[#9CA3AF] hover:text-white"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
