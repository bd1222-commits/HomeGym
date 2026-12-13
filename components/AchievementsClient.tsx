"use client";

import Link from "next/link";
import {
  ArrowRight,
  Award,
  Calendar,
  Crown,
  Flame,
  Lock,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import type { Achievement } from "@/types/database";

export interface MergedAchievement {
  achievement: Achievement;
  earnedAt: string | null;
}

function renderIcon(icon: string, earned: boolean) {
  const cls = earned ? "h-5 w-5 text-[#0E1117]" : "h-5 w-5 text-[#9CA3AF]";
  switch (icon) {
    case "flame":
      return <Flame className={cls} />;
    case "calendar":
      return <Calendar className={cls} />;
    case "trophy":
      return <Trophy className={cls} />;
    case "crown":
      return <Crown className={cls} />;
    case "sparkles":
      return <Sparkles className={cls} />;
    default:
      return <Zap className={cls} />;
  }
}

export function AchievementsClient({ items }: { items: MergedAchievement[] }) {
  const earnedCount = items.filter((i) => i.earnedAt !== null).length;

  return (
    <main className="mx-auto w-full max-w-lg space-y-5 px-5 py-5 sm:px-6 sm:py-7">
      <div className="flex items-center justify-between">
        <Link
          href="/profile"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-2 text-xs font-semibold text-white"
        >
          <ArrowRight className="h-3.5 w-3.5" />
          العودة لحسابي
        </Link>
        <span className="inline-flex items-center gap-1.5 text-xs text-[#C8FF00]">
          <Award className="h-4 w-4" />
          الشارات والإنجازات
        </span>
      </div>

      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
        <h1 className="font-heading text-xl font-bold text-white">
          إنجازاتك وشاراتك
        </h1>
        <p className="mt-1 text-xs text-[#9CA3AF]">
          تُحتسب جميع الشارات تلقائياً على السيرفر عند إتمام التمارين، ولا يمكن تكرار نفس الشارة.
        </p>
        <p className="font-numeric mt-3 text-sm font-bold text-[#C8FF00]">
          المكتسبة: {earnedCount} / {items.length}
        </p>
      </section>

      <section className="space-y-3">
        {items.map(({ achievement, earnedAt }) => {
          const earned = Boolean(earnedAt);
          return (
            <div
              key={achievement.id}
              className={`flex items-center justify-between gap-3 rounded-3xl border p-4 ${
                earned
                  ? "border-[#C8FF00]/40 bg-[#1A1F29]"
                  : "border-white/10 bg-[#1A1F29]/60 opacity-75"
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                    earned ? "bg-[#C8FF00]" : "bg-[#0E1117]"
                  }`}
                >
                  {renderIcon(achievement.icon, earned)}
                </div>
                <div>
                  <h2 className="font-heading text-sm font-bold text-white">
                    {achievement.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#9CA3AF]">
                    {achievement.description}
                  </p>
                  {earned && earnedAt && (
                    <p className="font-numeric mt-1 text-[11px] text-[#C8FF00]">
                      تم الحصول عليها:{" "}
                      {new Date(earnedAt).toLocaleDateString("ar-SA")}
                    </p>
                  )}
                </div>
              </div>

              <div className="shrink-0 text-left">
                {earned ? (
                  <span className="font-numeric inline-block rounded-lg bg-[#C8FF00]/15 px-2.5 py-1 text-xs font-bold text-[#C8FF00]">
                    +{achievement.xp_reward} XP
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0E1117] px-2.5 py-1 text-[11px] text-[#9CA3AF]">
                    <Lock className="h-3 w-3" />+{achievement.xp_reward}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </main>
  );
}
