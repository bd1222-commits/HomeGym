"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  Check,
  Dumbbell,
  Flame,
  Loader2,
  Minus,
  Plus,
  Ruler,
  Scale,
  ShieldCheck,
  Sparkles,
  Target,
  Zap,
} from "lucide-react";
import { trackAnalyticsEvent } from "@/lib/analytics";
import {
  clearOnboardingFromStorage,
  markFatLossQuizDoneInStorage,
  saveOnboardingToStorage,
  type ActivityLevelId,
  type OnboardingAnswers,
  type PhysicalConcernId,
} from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import { saveOnboardingAnswersToProfile } from "@/lib/sync-onboarding";
import { getDurationForLevel } from "@/lib/training/constants";
import type { FitnessLevel, SafetyTag, Track } from "@/types/database";

const TOTAL_STEPS = 9;

const GOAL_OPTIONS: Array<{
  value: Track;
  title: string;
  description: string;
}> = [
  {
    value: "fat_loss",
    title: "التخسيس وحرق الدهون",
    description:
      "خطة متدرجة لحرق السعرات الحرارية ونحت الجسم ورفع اللياقة بدون معدات.",
  },
  {
    value: "muscle",
    title: "الجسم بالكامل وبناء العضلات",
    description:
      "تقوية عضلات الجسم بالكامل وزيادة التحمل والكتلة العضلية بوزن الجسم.",
  },
];

const FITNESS_LEVEL_OPTIONS: Array<{
  value: FitnessLevel;
  title: string;
  durationBadge: string;
  description: string;
  lightning: 1 | 2 | 3;
}> = [
  {
    value: "beginner",
    title: "مبتدئ",
    durationBadge: "20 دقيقة يومياً",
    description: "أنا جديد تماماً في مجال اللياقة",
    lightning: 1,
  },
  {
    value: "intermediate",
    title: "متوسط",
    durationBadge: "40 دقيقة يومياً",
    description: "لدي خبرة وجاهز للتقدم",
    lightning: 2,
  },
  {
    value: "advanced",
    title: "متقدم",
    durationBadge: "60 دقيقة يومياً",
    description: "متحمس ولدي خبرة في تمارين متنوعة",
    lightning: 3,
  },
];

const ACTIVITY_OPTIONS: Array<{
  id: ActivityLevelId;
  shortLabel: string;
  title: string;
  description: string;
  weeklyDays: number;
}> = [
  {
    id: "sedentary",
    shortLabel: "جالس",
    title: "جالس أغلب اليوم",
    description: "عمل مكتبي أو حركة محدودة خلال اليوم دون تمارين منتظمة.",
    weeklyDays: 3,
  },
  {
    id: "lightly_active",
    shortLabel: "نشط خفيف",
    title: "نشط خفيف",
    description: "مشي خفيف أو حركة منزلية بسيطة 1–2 مرة أسبوعياً.",
    weeklyDays: 3,
  },
  {
    id: "active_3x",
    shortLabel: "نشط 3 مرات أسبوعياً",
    title: "نشط 3 مرات أسبوعياً",
    description: "تتحرك بانتظام وتتمرن بمعدل 3 جلسات في الأسبوع.",
    weeklyDays: 4,
  },
  {
    id: "very_active",
    shortLabel: "نشط جداً",
    title: "نشط جداً",
    description: "نمط حياة عالي الحركة وتمارين متكررة 5+ أيام أسبوعياً.",
    weeklyDays: 5,
  },
];

const PHYSICAL_CONCERN_OPTIONS: Array<{
  id: PhysicalConcernId;
  title: string;
  subtitle: string;
}> = [
  {
    id: "none",
    title: "لا، أنا بخير",
    subtitle:
      "مستعد لأداء جميع التمارين المنزلية بما فيها القفز والحركة السريعة.",
  },
  {
    id: "low_impact",
    title: "تأثير منخفض",
    subtitle:
      "مناسب للأشخاص الذين يعانون من السمنة — يحمي المفاصل ويستبدل القفز تلقائياً.",
  },
  {
    id: "no_jumping",
    title: "لا للقفز",
    subtitle:
      "لا ضوضاء، مناسب للشقق — يستبدل كل تمرين قفز ببديل منخفض التأثير تلقائياً.",
  },
];

const REMINDER_PRESETS = ["07:00", "17:00", "20:00", "21:30"] as const;

interface BmiInsight {
  bmi: number;
  categoryLabel: string;
  badgeColorClass: string;
  advice: string;
}

function computeBmiInsight(heightCm: number, weightKg: number): BmiInsight {
  const heightM = Math.max(1.0, heightCm / 100);
  const rawBmi = weightKg / (heightM * heightM);
  const bmi = Math.round(rawBmi * 10) / 10;

  if (bmi < 18.5) {
    return {
      bmi,
      categoryLabel: "نقص في الوزن",
      badgeColorClass: "bg-sky-500/15 text-sky-300",
      advice:
        "مؤشرك أقل من المعدل الطبيعي؛ سنركز معك على شد الجسم وبناء القوة دون إجهاد مفرط.",
    };
  }
  if (bmi < 25) {
    return {
      bmi,
      categoryLabel: "وزن مثالي",
      badgeColorClass: "bg-[#C8FF00]/15 text-[#C8FF00]",
      advice:
        "وزنك ضمن النطاق الصحي! خطتك اليومية ستساعدك على تحسين اللياقة وإبراز تناسق الجسم.",
    };
  }
  if (bmi < 30) {
    return {
      bmi,
      categoryLabel: "زيادة وزن",
      badgeColorClass: "bg-amber-500/15 text-amber-300",
      advice:
        "مؤشر ممتاز لبدء التحول! الالتزام بالتمارين اليومية المتدرجة سيصنع فرقاً واضحاً خلال 30 يوماً.",
    };
  }
  return {
    bmi,
    categoryLabel: "سمنة",
    badgeColorClass: "bg-[#FF6B00]/15 text-[#FF6B00]",
    advice:
      "البداية الذكية هي الأهم: نوصيك بخيار «تأثير منخفض» في الخطوات القادمة لحماية المفاصل وأداء التمارين بأمان.",
  };
}

export function OnboardingQuiz() {
  const router = useRouter();

  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Step 2: Primary Goal
  const [track, setTrack] = useState<Track>("fat_loss");

  // Step 3: Fitness Level (linked to 20 / 40 / 60 min)
  const [level, setLevel] = useState<FitnessLevel>("beginner");

  // Step 4: Activity Level (4 degrees)
  const [activityLevel, setActivityLevel] =
    useState<ActivityLevelId>("lightly_active");

  // Step 5: Height (canonical cm)
  const [heightUnit, setHeightUnit] = useState<"cm" | "ft">("cm");
  const [heightCm, setHeightCm] = useState<number>(170);

  // Step 6: Current Weight (canonical kg)
  const [weightUnit, setWeightUnit] = useState<"kg" | "lb">("kg");
  const [weightKg, setWeightKg] = useState<number>(80);

  // Step 7: Target Weight (canonical kg)
  const [targetWeightKg, setTargetWeightKg] = useState<number>(74);

  // Step 8: Physical Concerns (single selection)
  const [physicalConcern, setPhysicalConcern] =
    useState<PhysicalConcernId>("none");

  // Step 9: Workout Reminder
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderTime, setReminderTime] = useState("20:00");

  useEffect(() => {
    trackAnalyticsEvent("onboarding_start");
  }, []);

  const progressPercentage = Math.round((step / TOTAL_STEPS) * 100);

  const bmiInsight = useMemo(
    () => computeBmiInsight(heightCm, weightKg),
    [heightCm, weightKg]
  );

  const targetWeightSummary = useMemo(() => {
    const safeCurrent = Math.max(30, weightKg);
    const diffKg = safeCurrent - targetWeightKg;
    if (diffKg > 0) {
      const pct = Math.round((diffKg / safeCurrent) * 1000) / 10;
      let verdict = "هدف معقول!";
      if (pct > 20) {
        verdict = "هدف طموح — سنقسمه لمراحل صحية متدرجة!";
      } else if (pct > 10) {
        verdict = "هدف قوي وقابل للتحقيق!";
      }
      return {
        headline: `سوف تخسر ${pct}% من وزن الجسم — ${verdict}`,
        badge: `خسارة ${Math.round(diffKg * 10) / 10} كغ`,
      };
    }
    if (diffKg < 0) {
      const gainKg = Math.abs(diffKg);
      const pct = Math.round((gainKg / safeCurrent) * 1000) / 10;
      return {
        headline: `هدف زيادة ${pct}% كتلة صحية — خطة متوازنة وفعّالة!`,
        badge: `+${Math.round(gainKg * 10) / 10} كغ`,
      };
    }
    return {
      headline: "هدفك الحفاظ على الوزن مع شد الجسم ورفع اللياقة!",
      badge: "ثبات وتناسق",
    };
  }, [weightKg, targetWeightKg]);

  const displayedHeightFt = useMemo(() => {
    const totalInches = Math.round(heightCm / 2.54);
    const feet = Math.floor(totalInches / 12);
    const inches = totalInches % 12;
    return { feet, inches, decimalFt: (heightCm / 30.48).toFixed(1) };
  }, [heightCm]);

  const displayWeightValue =
    weightUnit === "kg"
      ? Math.round(weightKg * 10) / 10
      : Math.round(weightKg * 2.20462);

  const displayTargetWeightValue =
    weightUnit === "kg"
      ? Math.round(targetWeightKg * 10) / 10
      : Math.round(targetWeightKg * 2.20462);

  const adjustHeightCm = (deltaCm: number) => {
    setHeightCm((prev) =>
      Math.min(230, Math.max(120, Math.round(prev + deltaCm)))
    );
  };

  const adjustWeightKg = (deltaKg: number) => {
    setWeightKg((prev) =>
      Math.min(250, Math.max(35, Math.round((prev + deltaKg) * 10) / 10))
    );
  };

  const adjustTargetWeightKg = (deltaKg: number) => {
    setTargetWeightKg((prev) =>
      Math.min(240, Math.max(35, Math.round((prev + deltaKg) * 10) / 10))
    );
  };

  const handleFinish = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);

    try {
      const durationMinutes = getDurationForLevel(level);
      const selectedActivity =
        ACTIVITY_OPTIONS.find((a) => a.id === activityLevel) ??
        ACTIVITY_OPTIONS[1];
      const safetyTags: SafetyTag[] =
        physicalConcern === "low_impact" || physicalConcern === "no_jumping"
          ? ["no_jumping"]
          : [];

      const answers: OnboardingAnswers = {
        track,
        level,
        daily_minutes: durationMinutes,
        safety_tags: safetyTags,
        weekly_days: selectedActivity.weeklyDays,
        activity_level: activityLevel,
        height_cm: Math.round(heightCm),
        weight_kg: Math.round(weightKg * 10) / 10,
        target_weight_kg: Math.round(targetWeightKg * 10) / 10,
        physical_concern: physicalConcern,
        reminder_time: reminderEnabled ? reminderTime : null,
        fat_loss_quiz_completed: true,
        completed_at: new Date().toISOString(),
      };

      saveOnboardingToStorage(answers);
      markFatLossQuizDoneInStorage(answers);

      trackAnalyticsEvent("onboarding_complete", {
        track,
        level,
        dailyMinutes: durationMinutes,
        physicalConcern,
      });

      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { savedCore } = await saveOnboardingAnswersToProfile(
          supabase,
          user.id,
          answers
        );
        if (savedCore) {
          clearOnboardingFromStorage();
        }
        router.push("/dashboard");
        router.refresh();
      } else {
        router.push("/auth?mode=signup");
      }
    } catch {
      setSaveError("تعذّر حفظ بعض البيانات، لكن تم حفظ خطتك محلياً.");
      router.push("/dashboard");
    } finally {
      setSaving(false);
    }
  };

  const handleNext = () => {
    if (step < TOTAL_STEPS) {
      setStep((prev) => prev + 1);
      return;
    }
    void handleFinish();
  };

  const handleBack = () => {
    if (step > 1) {
      setStep((prev) => prev - 1);
    }
  };

  return (
    <div className="flex min-h-[82dvh] flex-col justify-between pb-4">
      <div>
        {/* Top Progress Bar + Navigation Header */}
        <div className="mb-7 space-y-3.5">
          <div className="flex items-center justify-between">
            {step > 1 ? (
              <button
                type="button"
                onClick={handleBack}
                className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#161B22] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] transition-colors hover:border-white/25"
              >
                <ArrowRight className="h-4 w-4" />
                <span>السابق</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 px-3 py-1.5 text-xs font-bold text-[#C8FF00]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>إعداد خطتك</span>
              </span>
            )}

            <span className="font-numeric text-xs font-semibold text-[#9CA3AF]">
              الخطوة {step} من {TOTAL_STEPS}
            </span>
          </div>

          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[#161B22]"
            role="progressbar"
            aria-valuenow={progressPercentage}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="تقدم اختبار التخصيص"
          >
            <div
              className="h-full rounded-full bg-[#C8FF00] transition-all duration-300 ease-out"
              style={{ width: `${progressPercentage}%` }}
            />
          </div>
        </div>

        {/* STEP 1: Welcome Screen */}
        {step === 1 && (
          <div className="animate-fade-in-up space-y-6 py-4">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl border border-[#C8FF00]/30 bg-[#161B22] text-[#C8FF00] shadow-[0_12px_36px_rgba(200,255,0,0.12)]">
              <Sparkles className="h-10 w-10" />
            </div>

            <div className="space-y-3 text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C8FF00]/15 px-3 py-1 text-xs font-bold text-[#C8FF00]">
                HomeGym
              </span>
              <h1 className="font-heading text-2xl leading-snug font-extrabold text-white sm:text-3xl">
                مرحباً، أهلاً بك في رحلتك إلى الجسد الذي تحلم به
              </h1>
              <p className="mx-auto max-w-md text-sm leading-relaxed text-[#9CA3AF]">
                إليك بعض الأسئلة البسيطة قبل تخصيص هدفك وجدولك اليومي
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-2 text-center">
              {[
                { label: "بدون معدات", value: "100%" },
                { label: "خطة يومية", value: "30 يوم" },
                { label: "بدائل ذكية", value: "تلقائية" },
              ].map((badge) => (
                <div
                  key={badge.label}
                  className="rounded-2xl border border-white/10 bg-[#161B22] p-3"
                >
                  <p className="font-numeric text-sm font-extrabold text-[#C8FF00]">
                    {badge.value}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                    {badge.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 2: Primary Goal */}
        {step === 2 && (
          <div className="animate-fade-in-up space-y-5">
            <div className="space-y-2">
              <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
                ما هدفك الأساسي؟
              </h1>
              <p className="text-sm text-[#9CA3AF]">
                اختر المسار الذي يناسب هدفك الآن لتخصيص جدولك الـ 30 يوماً.
              </p>
            </div>

            <div className="space-y-3">
              {GOAL_OPTIONS.map((option) => {
                const selected = track === option.value;
                const Icon = option.value === "fat_loss" ? Flame : Dumbbell;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setTrack(option.value)}
                    aria-pressed={selected}
                    className={`flex min-h-[88px] w-full cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 text-right transition-all active:scale-[0.99] ${
                      selected
                        ? "border-[#C8FF00] bg-[#C8FF00]/10 shadow-[0_0_0_1px_rgba(200,255,0,0.35)]"
                        : "border-white/10 bg-[#161B22] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                          selected
                            ? "bg-[#C8FF00] text-[#0E1117]"
                            : "bg-[#0E1117] text-[#C8FF00]"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="space-y-1">
                        <p
                          className={`font-heading text-base font-extrabold ${
                            selected ? "text-[#C8FF00]" : "text-white"
                          }`}
                        >
                          {option.title}
                        </p>
                        <p className="text-xs leading-relaxed text-[#9CA3AF]">
                          {option.description}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        selected
                          ? "border-[#C8FF00] bg-[#C8FF00] text-[#0E1117]"
                          : "border-white/20 bg-[#0E1117]"
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 3: Fitness Level (20 / 40 / 60 min) */}
        {step === 3 && (
          <div className="animate-fade-in-up space-y-5">
            <div className="space-y-2">
              <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
                ما مستوى لياقتك البدنية؟
              </h1>
              <p className="text-sm text-[#9CA3AF]">
                تُضبط مدة جلساتك اليومية تلقائياً حسب مستواك المختار.
              </p>
            </div>

            <div className="space-y-3">
              {FITNESS_LEVEL_OPTIONS.map((option) => {
                const selected = level === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setLevel(option.value)}
                    aria-pressed={selected}
                    className={`flex min-h-[84px] w-full cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 text-right transition-all active:scale-[0.99] ${
                      selected
                        ? "border-[#C8FF00] bg-[#C8FF00]/10 shadow-[0_0_0_1px_rgba(200,255,0,0.35)]"
                        : "border-white/10 bg-[#161B22] hover:border-white/25"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`font-heading text-base font-extrabold ${
                            selected ? "text-[#C8FF00]" : "text-white"
                          }`}
                        >
                          {option.title}
                        </span>
                        <span className="font-numeric rounded-lg bg-[#0E1117] px-2.5 py-0.5 text-[11px] font-bold text-[#C8FF00]">
                          {option.durationBadge}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[#9CA3AF]">
                        {option.description}
                      </p>
                      <div className="flex items-center gap-0.5 pt-0.5">
                        {Array.from({ length: 3 }, (_, idx) => (
                          <Zap
                            key={idx}
                            className={`h-3.5 w-3.5 ${
                              idx < option.lightning
                                ? "fill-[#C8FF00] text-[#C8FF00]"
                                : "text-white/20"
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        selected
                          ? "border-[#C8FF00] bg-[#C8FF00] text-[#0E1117]"
                          : "border-white/20 bg-[#0E1117]"
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 4: Activity Level (4-step selector bar) */}
        {step === 4 && (
          <div className="animate-fade-in-up space-y-5">
            <div className="space-y-2">
              <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
                ما مستوى نشاطك؟
              </h1>
              <p className="text-sm text-[#9CA3AF]">
                اختر الدرجة التي تصف روتينك الحركي الحالي بدقة.
              </p>
            </div>

            <div className="space-y-4 rounded-3xl border border-white/10 bg-[#161B22] p-4">
              <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-[#0E1117] p-1.5">
                {ACTIVITY_OPTIONS.map((opt, idx) => {
                  const isActive = activityLevel === opt.id;
                  const activeIndex = ACTIVITY_OPTIONS.findIndex(
                    (a) => a.id === activityLevel
                  );
                  const isPassed = idx <= activeIndex;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setActivityLevel(opt.id)}
                      aria-pressed={isActive}
                      className={`flex min-h-[48px] cursor-pointer flex-col items-center justify-center rounded-xl px-1.5 py-2 text-center transition-all ${
                        isActive
                          ? "bg-[#C8FF00] font-extrabold text-[#0E1117] shadow-sm"
                          : isPassed
                            ? "bg-[#C8FF00]/15 font-semibold text-[#C8FF00]"
                            : "text-[#9CA3AF] hover:text-white"
                      }`}
                    >
                      <span className="font-numeric text-[10px] opacity-80">
                        {idx + 1}/4
                      </span>
                      <span className="mt-0.5 text-[11px] leading-tight">
                        {opt.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(() => {
                const current =
                  ACTIVITY_OPTIONS.find((a) => a.id === activityLevel) ??
                  ACTIVITY_OPTIONS[1];
                return (
                  <div className="flex items-start gap-3 rounded-2xl border border-[#C8FF00]/25 bg-[#0E1117] p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C8FF00]/15 text-[#C8FF00]">
                      <Activity className="h-5 w-5" />
                    </span>
                    <div className="space-y-1">
                      <p className="font-heading text-base font-bold text-white">
                        {current.title}
                      </p>
                      <p className="text-xs leading-relaxed text-[#9CA3AF]">
                        {current.description}
                      </p>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* STEP 5: Height (cm / ft toggle) */}
        {step === 5 && (
          <div className="animate-fade-in-up space-y-5">
            <div className="space-y-2">
              <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
                ما طولك؟
              </h1>
              <p className="text-sm text-[#9CA3AF]">
                نستخدم الطول لحساب مؤشر كتلة الجسم بدقة.
              </p>
            </div>

            <div className="space-y-5 rounded-3xl border border-white/10 bg-[#161B22] p-5">
              <div className="mx-auto grid max-w-[220px] grid-cols-2 gap-1.5 rounded-2xl bg-[#0E1117] p-1">
                {(
                  [
                    { id: "cm" as const, label: "سم" },
                    { id: "ft" as const, label: "قدم" },
                  ] as const
                ).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setHeightUnit(u.id)}
                    className={`min-h-[38px] cursor-pointer rounded-xl text-xs font-bold transition ${
                      heightUnit === u.id
                        ? "bg-[#C8FF00] text-[#0E1117]"
                        : "text-[#9CA3AF] hover:text-white"
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#0E1117] p-4">
                <button
                  type="button"
                  onClick={() => adjustHeightCm(-1)}
                  aria-label="إنقاص الطول"
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-[#161B22] text-white hover:border-[#C8FF00]/50"
                >
                  <Minus className="h-5 w-5" />
                </button>

                <div className="text-center">
                  <div className="flex items-baseline justify-center gap-2">
                    <Ruler className="h-5 w-5 text-[#C8FF00]" />
                    {heightUnit === "cm" ? (
                      <span className="font-numeric text-4xl font-extrabold text-white">
                        {heightCm}
                      </span>
                    ) : (
                      <span className="font-numeric text-4xl font-extrabold text-white">
                        {displayedHeightFt.feet}&apos;{displayedHeightFt.inches}
                        &quot;
                      </span>
                    )}
                  </div>
                  <p className="font-numeric mt-1 text-xs font-semibold text-[#C8FF00]">
                    {heightUnit === "cm"
                      ? `سم (${displayedHeightFt.decimalFt} قدم)`
                      : `${heightCm} سم`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => adjustHeightCm(1)}
                  aria-label="زيادة الطول"
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-[#161B22] text-white hover:border-[#C8FF00]/50"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-2">
                <input
                  type="range"
                  min={120}
                  max={220}
                  value={heightCm}
                  onChange={(e) => setHeightCm(Number(e.target.value))}
                  aria-label="شريط تحديد الطول"
                  className="h-2 w-full cursor-pointer accent-[#C8FF00]"
                />
                <div className="font-numeric flex justify-between text-[11px] text-[#9CA3AF]">
                  <span>120 سم</span>
                  <span>170 سم</span>
                  <span>220 سم</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 6: Current Weight (kg / lb toggle) + Automatic BMI Card */}
        {step === 6 && (
          <div className="animate-fade-in-up space-y-5">
            <div className="space-y-2">
              <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
                ما هو وزنك الحالي؟
              </h1>
              <p className="text-sm text-[#9CA3AF]">
                يُحسب مؤشر كتلة الجسم (BMI) تلقائياً لإرشادك لنقطة البداية المناسبة.
              </p>
            </div>

            <div className="space-y-4 rounded-3xl border border-white/10 bg-[#161B22] p-5">
              <div className="mx-auto grid max-w-[220px] grid-cols-2 gap-1.5 rounded-2xl bg-[#0E1117] p-1">
                {(
                  [
                    { id: "kg" as const, label: "كغ" },
                    { id: "lb" as const, label: "رطل" },
                  ] as const
                ).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setWeightUnit(u.id)}
                    className={`min-h-[38px] cursor-pointer rounded-xl text-xs font-bold transition ${
                      weightUnit === u.id
                        ? "bg-[#C8FF00] text-[#0E1117]"
                        : "text-[#9CA3AF] hover:text-white"
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#0E1117] p-4">
                <button
                  type="button"
                  onClick={() =>
                    adjustWeightKg(weightUnit === "kg" ? -1 : -0.45)
                  }
                  aria-label="إنقاص الوزن"
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-[#161B22] text-white hover:border-[#C8FF00]/50"
                >
                  <Minus className="h-5 w-5" />
                </button>

                <div className="text-center">
                  <div className="flex items-baseline justify-center gap-2">
                    <Scale className="h-5 w-5 text-[#C8FF00]" />
                    <span className="font-numeric text-4xl font-extrabold text-white">
                      {displayWeightValue}
                    </span>
                  </div>
                  <p className="font-numeric mt-1 text-xs font-semibold text-[#C8FF00]">
                    {weightUnit === "kg" ? "كيلوغرام (كغ)" : "رطل (lb)"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    adjustWeightKg(weightUnit === "kg" ? 1 : 0.45)
                  }
                  aria-label="زيادة الوزن"
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-[#161B22] text-white hover:border-[#C8FF00]/50"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </div>

              <input
                type="range"
                min={40}
                max={180}
                step={0.5}
                value={weightKg}
                onChange={(e) => setWeightKg(Number(e.target.value))}
                aria-label="شريط تحديد الوزن الحالي"
                className="h-2 w-full cursor-pointer accent-[#C8FF00]"
              />
            </div>

            <div className="space-y-2.5 rounded-3xl border border-[#C8FF00]/25 bg-[#161B22] p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-[#9CA3AF]">
                    مؤشر كتلة الجسم (BMI)
                  </p>
                  <p className="font-numeric mt-0.5 text-2xl font-extrabold text-white">
                    {bmiInsight.bmi}
                  </p>
                </div>
                <span
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold ${bmiInsight.badgeColorClass}`}
                >
                  {bmiInsight.categoryLabel}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#9CA3AF]">
                {bmiInsight.advice}
              </p>
            </div>
          </div>
        )}

        {/* STEP 7: Target Weight + Difference/Percentage Card */}
        {step === 7 && (
          <div className="animate-fade-in-up space-y-5">
            <div className="space-y-2">
              <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
                ما هو وزنك المستهدف؟
              </h1>
              <p className="text-sm text-[#9CA3AF]">
                حدد الوزن الذي تسعى للوصول إليه بنهاية التزامك.
              </p>
            </div>

            <div className="space-y-4 rounded-3xl border border-white/10 bg-[#161B22] p-5">
              <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#0E1117] p-4">
                <button
                  type="button"
                  onClick={() =>
                    adjustTargetWeightKg(weightUnit === "kg" ? -1 : -0.45)
                  }
                  aria-label="إنقاص الوزن المستهدف"
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-[#161B22] text-white hover:border-[#C8FF00]/50"
                >
                  <Minus className="h-5 w-5" />
                </button>

                <div className="text-center">
                  <div className="flex items-baseline justify-center gap-2">
                    <Target className="h-5 w-5 text-[#C8FF00]" />
                    <span className="font-numeric text-4xl font-extrabold text-white">
                      {displayTargetWeightValue}
                    </span>
                  </div>
                  <p className="font-numeric mt-1 text-xs font-semibold text-[#C8FF00]">
                    {weightUnit === "kg" ? "كغ مستهدف" : "رطل مستهدف"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    adjustTargetWeightKg(weightUnit === "kg" ? 1 : 0.45)
                  }
                  aria-label="زيادة الوزن المستهدف"
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-[#161B22] text-white hover:border-[#C8FF00]/50"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </div>

              <input
                type="range"
                min={40}
                max={180}
                step={0.5}
                value={targetWeightKg}
                onChange={(e) => setTargetWeightKg(Number(e.target.value))}
                aria-label="شريط تحديد الوزن المستهدف"
                className="h-2 w-full cursor-pointer accent-[#C8FF00]"
              />
            </div>

            <div className="space-y-2 rounded-3xl border border-[#C8FF00]/30 bg-[#161B22] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#9CA3AF]">
                  تقدير التغيير المستهدف
                </span>
                <span className="font-numeric rounded-lg bg-[#C8FF00]/15 px-2.5 py-1 text-xs font-bold text-[#C8FF00]">
                  {targetWeightSummary.badge}
                </span>
              </div>
              <p className="font-heading text-base font-extrabold text-white">
                {targetWeightSummary.headline}
              </p>
            </div>
          </div>
        )}

        {/* STEP 8: Physical Concerns (Single Select, auto-swaps jumping exercises) */}
        {step === 8 && (
          <div className="animate-fade-in-up space-y-5">
            <div className="space-y-2">
              <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
                ما هي مخاوفك الجسدية؟
              </h1>
              <p className="text-sm text-[#9CA3AF]">
                اختيار «تأثير منخفض» أو «لا للقفز» يفعّل بدائل بدون قفز تلقائياً
                في جلساتك اليومية.
              </p>
            </div>

            <div className="space-y-3">
              {PHYSICAL_CONCERN_OPTIONS.map((option) => {
                const selected = physicalConcern === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setPhysicalConcern(option.id)}
                    aria-pressed={selected}
                    className={`flex min-h-[78px] w-full cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 text-right transition-all active:scale-[0.99] ${
                      selected
                        ? "border-[#C8FF00] bg-[#C8FF00]/10 shadow-[0_0_0_1px_rgba(200,255,0,0.35)]"
                        : "border-white/10 bg-[#161B22] hover:border-white/25"
                    }`}
                  >
                    <div className="space-y-1">
                      <p
                        className={`font-heading text-base font-bold ${
                          selected ? "text-[#C8FF00]" : "text-white"
                        }`}
                      >
                        {option.title}
                      </p>
                      <p className="text-xs leading-relaxed text-[#9CA3AF]">
                        {option.subtitle}
                      </p>
                    </div>

                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        selected
                          ? "border-[#C8FF00] bg-[#C8FF00] text-[#0E1117]"
                          : "border-white/20 bg-[#0E1117]"
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {(physicalConcern === "low_impact" ||
              physicalConcern === "no_jumping") && (
              <div className="flex items-center gap-2 rounded-2xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 px-4 py-3 text-xs font-semibold text-[#C8FF00]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>
                  تم تفعيل الحماية: سيتم استبدال كل تمرين يحتوي على قفز ببديله
                  منخفض التأثير تلقائياً.
                </span>
              </div>
            )}
          </div>
        )}

        {/* STEP 9: Workout Reminder Time or Skip */}
        {step === 9 && (
          <div className="animate-fade-in-up space-y-5">
            <div className="space-y-2">
              <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
                تذكيرك بممارسة التمارين
              </h1>
              <p className="text-sm text-[#9CA3AF]">
                اختر الوقت المفضل لتذكيرك اليومي بالجلسة أو اختر عدم التفعيل.
              </p>
            </div>

            <div className="space-y-3">
              <div
                onClick={() => setReminderEnabled(true)}
                className={`cursor-pointer rounded-2xl border p-4 transition-all ${
                  reminderEnabled
                    ? "border-[#C8FF00] bg-[#C8FF00]/10 shadow-[0_0_0_1px_rgba(200,255,0,0.35)]"
                    : "border-white/10 bg-[#161B22]"
                }`}
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0E1117] text-[#C8FF00]">
                      <Bell className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="font-heading text-sm font-bold text-white">
                        تفعيل التذكير اليومي
                      </p>
                      <p className="text-[11px] text-[#9CA3AF]">
                        تذكير في الوقت الذي يناسب جدولك
                      </p>
                    </div>
                  </div>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      reminderEnabled
                        ? "border-[#C8FF00] bg-[#C8FF00] text-[#0E1117]"
                        : "border-white/20 bg-[#0E1117]"
                    }`}
                  >
                    {reminderEnabled && (
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    )}
                  </span>
                </div>

                <div className="space-y-3">
                  <input
                    type="time"
                    dir="ltr"
                    value={reminderTime}
                    onChange={(e) => {
                      setReminderEnabled(true);
                      setReminderTime(e.target.value || "20:00");
                    }}
                    className="font-numeric min-h-[52px] w-full rounded-2xl border border-white/15 bg-[#0E1117] px-4 text-center text-2xl font-extrabold text-[#C8FF00] focus:border-[#C8FF00] focus:outline-none"
                  />

                  <div className="grid grid-cols-4 gap-2">
                    {REMINDER_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setReminderEnabled(true);
                          setReminderTime(preset);
                        }}
                        className={`font-numeric min-h-[38px] cursor-pointer rounded-xl border text-xs font-bold transition ${
                          reminderEnabled && reminderTime === preset
                            ? "border-[#C8FF00] bg-[#C8FF00] text-[#0E1117]"
                            : "border-white/10 bg-[#0E1117] text-[#9CA3AF] hover:text-white"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setReminderEnabled(false)}
                aria-pressed={!reminderEnabled}
                className={`flex min-h-[64px] w-full cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 text-right transition-all ${
                  !reminderEnabled
                    ? "border-[#C8FF00] bg-[#C8FF00]/10 shadow-[0_0_0_1px_rgba(200,255,0,0.35)]"
                    : "border-white/10 bg-[#161B22] hover:border-white/25"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0E1117] text-[#9CA3AF]">
                    <BellOff className="h-5 w-5" />
                  </span>
                  <span
                    className={`font-heading text-sm font-bold ${
                      !reminderEnabled ? "text-[#C8FF00]" : "text-white"
                    }`}
                  >
                    لا، لا أحتاجه
                  </span>
                </div>

                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                    !reminderEnabled
                      ? "border-[#C8FF00] bg-[#C8FF00] text-[#0E1117]"
                      : "border-white/20 bg-[#0E1117]"
                  }`}
                >
                  {!reminderEnabled && (
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  )}
                </span>
              </button>
            </div>
          </div>
        )}

        {saveError && (
          <p className="mt-4 text-center text-xs text-amber-300">{saveError}</p>
        )}
      </div>

      {/* Bottom Sticky Action Button */}
      <div className="pt-6">
        <button
          type="button"
          disabled={saving}
          onClick={handleNext}
          className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3.5 text-base font-extrabold text-[#0E1117] shadow-[0_8px_28px_rgba(200,255,0,0.22)] transition-all active:scale-[0.98] disabled:opacity-60"
        >
          {saving ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>جارٍ تجهيز خطتك...</span>
            </>
          ) : step === 1 ? (
            <>
              <span>البداية</span>
              <ArrowLeft className="h-5 w-5" />
            </>
          ) : (
            <>
              <span>{step === TOTAL_STEPS ? "التالي — ابدأ خطتي" : "التالي"}</span>
              <ArrowLeft className="h-5 w-5" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
