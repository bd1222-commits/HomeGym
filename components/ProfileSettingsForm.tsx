"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Loader2, Save } from "lucide-react";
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

interface ProfileSettingsFormProps {
  profile: Profile;
}

const SAFETY_OPTIONS: SafetyTag[] = [
  "no_jumping",
  "knee_friendly",
  "back_friendly",
  "wrist_friendly",
];
const TRAINING_DURATION_VALUES = [20, 40, 60] as const;

export function ProfileSettingsForm({ profile }: ProfileSettingsFormProps) {
  const router = useRouter();

  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [track, setTrack] = useState<Track>(profile.track ?? "muscle");
  const [level, setLevel] = useState<FitnessLevel>(profile.level ?? "beginner");
  const [selectedDuration, setSelectedDuration] = useState<TrainingDuration>(
    normalizeTrainingDuration(profile.selected_duration_minutes, profile.level)
  );
  const [safetyTags, setSafetyTags] = useState<SafetyTag[]>(
    Array.isArray(profile.safety_tags) ? profile.safety_tags : []
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState(false);

  const toggleSafetyTag = (tag: SafetyTag) => {
    setSavedMsg(false);
    setSafetyTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedMsg(false);

    const trimmedName = displayName.trim();
    if (trimmedName.length < 2) {
      setErrorMsg("يرجى إدخال لقب لا يقل عن حرفين.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          display_name: trimmedName.slice(0, 40),
          track,
          level,
          daily_minutes: selectedDuration,
          selected_duration_minutes: selectedDuration,
          safety_tags: safetyTags,
        })
        .eq("id", profile.id);

      if (error) {
        setErrorMsg("تعذّر حفظ التغييرات. حاول مرة أخرى.");
        setSaving(false);
        return;
      }

      setSavedMsg(true);
      setSaving(false);
      router.refresh();
    } catch {
      setErrorMsg("حدث خطأ أثناء الحفظ. تحقق من اتصالك.");
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="space-y-5 rounded-3xl border border-white/10 bg-[#1A1F29] p-5"
    >
      <h2 className="font-heading text-base font-bold text-white">
        إعدادات الحساب والخطة
      </h2>

      {/* Display Name */}
      <div className="space-y-1.5">
        <label
          htmlFor="profile-display-name"
          className="block text-xs font-medium text-[#FFFFFF]"
        >
          اللقب في التصنيف والدردشة
        </label>
        <input
          id="profile-display-name"
          type="text"
          maxLength={40}
          value={displayName}
          onChange={(e) => {
            setDisplayName(e.target.value);
            setSavedMsg(false);
          }}
          className="min-h-[48px] w-full rounded-2xl border border-white/15 bg-[#0E1117] px-4 text-sm text-white focus:border-[#C8FF00] focus:outline-none"
        />
      </div>

      {/* Track */}
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#FFFFFF]">المسار الأساسي</p>
        <div className="grid grid-cols-2 gap-2">
          {(["muscle", "fat_loss"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setTrack(option);
                setSavedMsg(false);
              }}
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
        <p className="text-xs font-medium text-[#FFFFFF]">المستوى الرياضي</p>
        <div className="grid grid-cols-3 gap-2">
          {(["beginner", "intermediate", "advanced"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setLevel(option);
                setSelectedDuration(getDurationForLevel(option));
                setSavedMsg(false);
              }}
              className={`min-h-[42px] cursor-pointer rounded-2xl border px-2 text-xs font-semibold transition-all ${
                level === option
                  ? "border-[#C8FF00] bg-[#C8FF00]/15 text-[#C8FF00]"
                  : "border-white/10 bg-[#0E1117] text-[#9CA3AF]"
              }`}
            >
              {LEVEL_LABELS[option]}
            </button>
          ))}
        </div>
      </div>

      {/* Daily Minutes */}
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#FFFFFF]">المدة اليومية</p>
        <div className="grid grid-cols-3 gap-2">
          {TRAINING_DURATION_VALUES.map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => {
                setSelectedDuration(mins);
                setSavedMsg(false);
              }}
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
      <div className="space-y-2">
        <p className="text-xs font-medium text-[#FFFFFF]">مراعاة الأمان والمفاصل</p>
        <div className="space-y-2">
          {SAFETY_OPTIONS.map((tag) => {
            const active = safetyTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleSafetyTag(tag)}
                className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2 text-xs font-medium transition-all ${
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

      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-3.5 py-2.5 text-xs font-semibold text-[#C8FF00]">
          <CheckCircle2 className="h-4 w-4" />
          <span>تم حفظ تحديثات حسابك بنجاح</span>
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        className="flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3 text-sm font-bold text-[#0E1117] transition-transform active:scale-[0.98] disabled:opacity-60"
      >
        {saving ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Save className="h-4 w-4" />
        )}
        <span>حفظ التغييرات</span>
      </button>
    </form>
  );
}
