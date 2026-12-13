"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Crown,
  Loader2,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Challenge } from "@/types/database";

export interface EnrichedChallengeItem {
  challenge: Challenge;
  joined: boolean;
  rewardClaimed: boolean;
  serverProgress: number;
  participantsCount: number;
  userRank: number | null;
}

interface ChallengesClientProps {
  userId: string;
  isPro: boolean;
  initialItems: EnrichedChallengeItem[];
}

export function ChallengesClient({
  userId,
  isPro,
  initialItems,
}: ChallengesClientProps) {
  const router = useRouter();
  const [items, setItems] = useState<EnrichedChallengeItem[]>(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleJoin = async (item: EnrichedChallengeItem) => {
    setErrorMsg(null);
    setFeedback(null);
    if (item.challenge.eligibility === "pro_only" && !isPro) {
      router.push("/pricing");
      return;
    }

    setBusyId(item.challenge.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("user_challenges").insert({
        user_id: userId,
        challenge_id: item.challenge.id,
        progress_value: item.serverProgress,
      });
      if (error) throw error;

      setItems((prev) =>
        prev.map((x) =>
          x.challenge.id === item.challenge.id
            ? {
                ...x,
                joined: true,
                participantsCount: x.participantsCount + 1,
              }
            : x
        )
      );
      setFeedback(`تم انضمامك لتحدي "${item.challenge.title}"!`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر الانضمام للتحدي."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleClaim = async (item: EnrichedChallengeItem) => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyId(item.challenge.id);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("claim_challenge_reward", {
        p_challenge_id: item.challenge.id,
      });
      if (error) throw error;

      const res = data as {
        claimed?: boolean;
        already_claimed?: boolean;
        reward_xp: number;
      };

      setItems((prev) =>
        prev.map((x) =>
          x.challenge.id === item.challenge.id
            ? { ...x, rewardClaimed: true }
            : x
        )
      );
      if (res.already_claimed) {
        setFeedback("تم استلام مكافأة هذا التحدي مسبقاً.");
      } else {
        setFeedback(`مبروك! حصلت على +${res.reward_xp} XP بعد التحقق من السيرفر.`);
      }
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "لم تصل لهدف التحدي بعد حسب سجلات السيرفر."
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="mx-auto w-full max-w-lg space-y-5 px-5 py-5 sm:px-6 sm:py-7">
      <div className="flex items-center justify-between">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-2 text-xs font-semibold text-white"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          العودة لليوم
        </Link>
        <span className="inline-flex items-center gap-1.5 text-xs text-[#C8FF00]">
          <Trophy className="h-4 w-4" />
          التحديات الشهرية
        </span>
      </div>

      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
        <h1 className="font-heading text-xl font-bold text-white">
          تحديات المجتمع الشهرية
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
          انضم إلى التحديات النشطة وتابع تقدمك وترتيبك، واستلم نقاط المكافأة بعد التحقق التلقائي من إنجازك على السيرفر.
        </p>
      </section>

      {feedback && (
        <div className="rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs text-[#C8FF00]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-10 text-center text-xs text-[#9CA3AF]">
          لا توجد تحديات نشطة في الوقت الحالي. ترقب الإطلاق القادم من الإدارة.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const { challenge, joined, rewardClaimed, serverProgress } = item;
            const pct = Math.min(
              100,
              Math.round((serverProgress / challenge.target_value) * 100)
            );
            const ineligiblePro =
              challenge.eligibility === "pro_only" && !isPro;
            const ineligibleFree =
              challenge.eligibility === "free_only" && isPro;
            const goalMet = serverProgress >= challenge.target_value;

            return (
              <article
                key={challenge.id}
                className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-numeric inline-flex items-center gap-1 rounded-full bg-[#C8FF00]/15 px-2.5 py-0.5 font-bold text-[#C8FF00]">
                    <Zap className="h-3 w-3" />+{challenge.reward_xp} XP
                  </span>
                  <div className="flex items-center gap-2 text-[#9CA3AF]">
                    <span className="font-numeric inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {item.participantsCount} مشارك
                    </span>
                    {item.userRank && (
                      <span className="font-numeric rounded-lg bg-[#0E1117] px-2 py-0.5 text-white">
                        ترتيبك #{item.userRank}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <h2 className="font-heading text-lg font-bold text-white">
                    {challenge.title}
                  </h2>
                  {challenge.description && (
                    <p className="mt-1 text-xs text-[#9CA3AF]">
                      {challenge.description}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#9CA3AF]">التقدم الفعلي</span>
                    <span className="font-numeric font-bold text-white">
                      {Math.min(serverProgress, challenge.target_value)} /{" "}
                      {challenge.target_value} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#C8FF00]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="pt-1">
                  {rewardClaimed ? (
                    <div className="flex min-h-[42px] items-center justify-center gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 text-xs font-bold text-[#C8FF00]">
                      <CheckCircle2 className="h-4 w-4" />
                      تم إكمال التحدي واستلام المكافأة
                    </div>
                  ) : joined ? (
                    <button
                      type="button"
                      disabled={!goalMet || busyId === challenge.id}
                      onClick={() => void handleClaim(item)}
                      className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl text-xs font-bold transition ${
                        goalMet
                          ? "cursor-pointer bg-[#C8FF00] text-[#0E1117]"
                          : "cursor-not-allowed border border-white/10 bg-[#0E1117] text-[#9CA3AF]"
                      }`}
                    >
                      {busyId === challenge.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Award className="h-4 w-4" />
                      )}
                      {goalMet
                        ? "استلام المكافأة الآن"
                        : `أكمل ${challenge.target_value - serverProgress} إضافية للاستلام`}
                    </button>
                  ) : ineligiblePro ? (
                    <Link
                      href="/pricing"
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 text-xs font-bold text-[#C8FF00]"
                    >
                      <Crown className="h-4 w-4" />
                      تحدٍ حصري لمشتركي PRO
                    </Link>
                  ) : ineligibleFree ? (
                    <div className="rounded-2xl border border-white/10 bg-[#0E1117] py-2.5 text-center text-xs text-[#9CA3AF]">
                      مخصص لأعضاء الباقة المجانية
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === challenge.id}
                      onClick={() => void handleJoin(item)}
                      className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] text-xs font-bold text-[#0E1117]"
                    >
                      {busyId === challenge.id && (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      )}
                      المشاركة في التحدي
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
