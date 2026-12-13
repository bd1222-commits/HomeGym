export interface RankInfo {
  title: string;
  minXp: number;
  nextThreshold: number | null;
  nextRankTitle: string | null;
  xpToNext: number;
  progressPercent: number;
}

const RANK_TIERS: Array<{
  title: string;
  minXp: number;
  nextThreshold: number | null;
  nextRankTitle: string | null;
}> = [
  {
    title: "مبتدئ",
    minXp: 0,
    nextThreshold: 300,
    nextRankTitle: "ملتزم",
  },
  {
    title: "ملتزم",
    minXp: 300,
    nextThreshold: 1000,
    nextRankTitle: "مقاتل",
  },
  {
    title: "مقاتل",
    minXp: 1000,
    nextThreshold: 2500,
    nextRankTitle: "وحش الجيم المنزلي",
  },
  {
    title: "وحش الجيم المنزلي",
    minXp: 2500,
    nextThreshold: null,
    nextRankTitle: null,
  },
];

export function getRankInfo(rawXp: number | null | undefined): RankInfo {
  const xp = Math.max(0, rawXp ?? 0);

  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    const tier = RANK_TIERS[i];
    if (xp >= tier.minXp) {
      if (tier.nextThreshold === null) {
        return {
          title: tier.title,
          minXp: tier.minXp,
          nextThreshold: null,
          nextRankTitle: null,
          xpToNext: 0,
          progressPercent: 100,
        };
      }

      const span = tier.nextThreshold - tier.minXp;
      const gained = xp - tier.minXp;
      const progressPercent = Math.min(
        100,
        Math.max(0, Math.round((gained / span) * 100))
      );

      return {
        title: tier.title,
        minXp: tier.minXp,
        nextThreshold: tier.nextThreshold,
        nextRankTitle: tier.nextRankTitle,
        xpToNext: Math.max(0, tier.nextThreshold - xp),
        progressPercent,
      };
    }
  }

  return {
    title: "مبتدئ",
    minXp: 0,
    nextThreshold: 300,
    nextRankTitle: "ملتزم",
    xpToNext: 300,
    progressPercent: 0,
  };
}
