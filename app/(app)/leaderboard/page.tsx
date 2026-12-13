import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Crown, Flame, Medal, Sparkles, Timer, Trophy, Zap } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { getRankInfo } from "@/lib/ranks";
import { createClient } from "@/lib/supabase/server";
import type { LeaderboardEntry } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "التصنيف والرتب",
  description: "لوحة المتصدرين وأعلى نقاط XP في HomeGym.",
};

export default async function LeaderboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/auth");
  }

  const [{ data: myProfileData }, { data: topUsersData }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, xp, current_streak, total_minutes, is_pro")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("id, display_name, xp, current_streak, total_minutes, is_pro")
      .order("xp", { ascending: false })
      .limit(50),
  ]);

  const topUsers = (topUsersData ?? []) as LeaderboardEntry[];
  const myProfile = (myProfileData as LeaderboardEntry | null) ?? {
    id: user.id,
    display_name: user.email?.split("@")[0] ?? "بطل HomeGym",
    xp: 0,
    current_streak: 0,
    total_minutes: 0,
    is_pro: false,
  };

  const myTopIndex = topUsers.findIndex((entry) => entry.id === user.id);
  let myPosition = myTopIndex >= 0 ? myTopIndex + 1 : 1;

  if (myTopIndex < 0) {
    const { count } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .gt("xp", myProfile.xp);
    myPosition = (count ?? 0) + 1;
  }

  const myRank = getRankInfo(myProfile.xp);

  return (
    <main className="mx-auto w-full max-w-lg space-y-5 px-5 py-5 sm:px-6 sm:py-7">
      <header className="flex items-center justify-between">
        <BrandLogo href="/dashboard" compact />
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-1.5 text-xs font-semibold text-[#C8FF00]">
          <Trophy className="h-3.5 w-3.5" />
          <span>أفضل 50 متسابقاً</span>
        </span>
      </header>

      <div className="space-y-1">
        <h1 className="font-heading text-2xl font-extrabold text-white">
          لوحة التصنيف والرتب
        </h1>
        <p className="text-xs text-[#9CA3AF]">
          اجمع نقاط XP عبر إكمال التمارين اليومية وتقدّم في الترتيب.
        </p>
      </div>

      {/* Pinned Current User Rank Card */}
      <section className="rounded-3xl border border-[#C8FF00]/40 bg-[#1A1F29] p-5 shadow-[0_10px_30px_rgba(0,0,0,0.3)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="font-numeric flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#C8FF00] text-lg font-extrabold text-[#0E1117]">
              #{myPosition}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <p className="font-heading text-base font-bold text-white">
                  {myProfile.display_name?.trim() || "أنت"}
                </p>
                {myProfile.is_pro && (
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-[#C8FF00] px-1.5 py-0.5 text-[10px] font-bold text-[#0E1117]">
                    <Crown className="h-2.5 w-2.5" />
                    PRO
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#C8FF00]">
                رتبتك الحالية: {myRank.title}
              </p>
            </div>
          </div>

          <div className="text-left">
            <p className="font-numeric text-lg font-extrabold text-[#C8FF00]">
              {myProfile.xp} XP
            </p>
            <p className="font-numeric inline-flex items-center gap-1 text-[11px] text-[#9CA3AF]">
              <Flame className="h-3 w-3 text-[#FF6B00]" />
              <span>{myProfile.current_streak} يوم</span>
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2 rounded-2xl bg-[#0E1117] p-3.5">
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[#1A1F29]"
            role="progressbar"
            aria-valuenow={myRank.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-[#C8FF00]"
              style={{ width: `${myRank.progressPercent}%` }}
            />
          </div>
          <p className="text-xs text-[#9CA3AF]">
            {myRank.nextRankTitle ? (
              <>
                متبقي{" "}
                <span className="font-numeric font-bold text-white">
                  {myRank.xpToNext} نقطة XP
                </span>{" "}
                لترتقي إلى{" "}
                <span className="font-semibold text-[#C8FF00]">
                  {myRank.nextRankTitle}
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-[#C8FF00]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>أنت في أعلى رتبة: وحش الجيم المنزلي!</span>
              </span>
            )}
          </p>
        </div>
      </section>

      {/* Top 50 Leaderboard List */}
      <section className="space-y-2.5">
        {topUsers.length > 0 ? (
          topUsers.map((entry, idx) => {
            const rankNumber = idx + 1;
            const entryRank = getRankInfo(entry.xp);
            const isSelf = entry.id === user.id;

            return (
              <article
                key={entry.id}
                className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 transition-colors ${
                  isSelf
                    ? "border-[#C8FF00]/60 bg-[#C8FF00]/10"
                    : "border-white/10 bg-[#1A1F29]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`font-numeric flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${
                      rankNumber === 1
                        ? "bg-[#C8FF00] text-[#0E1117]"
                        : rankNumber <= 3
                          ? "border border-[#C8FF00]/40 bg-[#0E1117] text-[#C8FF00]"
                          : "bg-[#0E1117] text-[#9CA3AF]"
                    }`}
                  >
                    {rankNumber <= 3 ? (
                      <Medal className="h-4 w-4" />
                    ) : (
                      rankNumber
                    )}
                  </span>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <p className="font-heading truncate text-sm font-bold text-white">
                        {entry.display_name?.trim() || "بطل HomeGym"}
                      </p>
                      {entry.is_pro && (
                        <span className="inline-flex shrink-0 items-center rounded-md bg-[#C8FF00] px-1.5 py-0.5 text-[10px] font-bold text-[#0E1117]">
                          PRO
                        </span>
                      )}
                      {isSelf && (
                        <span className="shrink-0 rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          أنت
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#9CA3AF]">
                      <span className="text-[#C8FF00]">{entryRank.title}</span>
                      <span>•</span>
                      <span className="font-numeric inline-flex items-center gap-1">
                        <Flame className="h-3 w-3 text-[#FF6B00]" />
                        {entry.current_streak}
                      </span>
                      <span>•</span>
                      <span className="font-numeric inline-flex items-center gap-1">
                        <Timer className="h-3 w-3" />
                        {entry.total_minutes} د
                      </span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-left">
                  <p className="font-numeric inline-flex items-center gap-1 text-sm font-extrabold text-white">
                    <Zap className="h-3.5 w-3.5 text-[#C8FF00]" />
                    <span>{entry.xp}</span>
                  </p>
                  <p className="text-[10px] text-[#9CA3AF]">XP</p>
                </div>
              </article>
            );
          })
        ) : (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#1A1F29] p-6 text-center text-sm text-[#9CA3AF]">
            لا يوجد متسابقون مسجلون بعد. كن أول المتصدرين اليوم!
          </div>
        )}
      </section>
    </main>
  );
}
