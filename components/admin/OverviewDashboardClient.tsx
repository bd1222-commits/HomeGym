"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  Crown,
  DollarSign,
  Dumbbell,
  Loader2,
  Percent,
  TrendingDown,
  UserPlus,
  Users,
} from "lucide-react";
import type { OverviewAnalyticsData } from "@/components/admin/OverviewCharts";
import { createClient } from "@/lib/supabase/client";

const LazyOverviewCharts = dynamic(
  () => import("@/components/admin/OverviewCharts"),
  {
    loading: () => (
      <div className="flex h-48 items-center justify-center rounded-3xl border border-white/10 bg-[#1A1F29]">
        <Loader2 className="h-6 w-6 animate-spin text-[#C8FF00]" />
      </div>
    ),
    ssr: false,
  }
);

const TIME_FILTERS = [
  { label: "آخر 7 أيام", days: 7 },
  { label: "آخر 30 يوماً", days: 30 },
  { label: "آخر 90 يوماً", days: 90 },
  { label: "هذا العام", days: 365 },
];

export function OverviewDashboardClient({
  initialData,
}: {
  initialData: OverviewAnalyticsData;
}) {
  const [data, setData] = useState<OverviewAnalyticsData>(initialData);
  const [selectedDays, setSelectedDays] = useState(30);
  const [loading, setLoading] = useState(false);

  const handleRangeChange = async (days: number) => {
    setSelectedDays(days);
    setLoading(true);
    try {
      const supabase = createClient();
      const { data: nextData, error } = await supabase.rpc(
        "admin_get_overview_analytics",
        { p_days: days }
      );
      if (!error && nextData) {
        setData(nextData as OverviewAnalyticsData);
      }
    } finally {
      setLoading(false);
    }
  };

  const k = data.kpis;
  const kpiCards = [
    { label: "إجمالي المستخدمين", value: k.total_users, icon: Users },
    { label: "المستخدمون الجدد اليوم", value: k.new_users_today, icon: UserPlus },
    { label: "النشطون يومياً (DAU)", value: k.dau, icon: Activity },
    { label: "النشطون أسبوعياً (WAU)", value: k.wau, icon: Activity },
    { label: "النشطون شهرياً (MAU)", value: k.mau, icon: Activity },
    { label: "إجمالي مشتركي PRO", value: k.total_pro, icon: Crown, accent: true },
    {
      label: "الاشتراكات النشطة",
      value: k.active_subscriptions,
      icon: Crown,
    },
    {
      label: "إجمالي الإيرادات المسجلة",
      value: `${Number(k.total_revenue).toFixed(2)} ر.س`,
      icon: DollarSign,
      accent: true,
    },
    {
      label: "التمارين المكتملة",
      value: k.completed_workouts,
      icon: Dumbbell,
    },
    {
      label: "متوسط إكمال البرامج",
      value: `${k.avg_program_completion}%`,
      icon: Percent,
    },
    {
      label: "معدل التحويل Free → PRO",
      value: `${k.free_to_pro_rate}%`,
      icon: Percent,
    },
    {
      label: "معدل إلغاء الاشتراكات",
      value: `${k.churn_rate}%`,
      icon: TrendingDown,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Time Range Filter */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white">
            لوحة القيادة الرئيسية
          </h1>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            إحصائيات وتحليلات حية من قاعدة بيانات HomeGym.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/10 bg-[#1A1F29] p-1">
          {TIME_FILTERS.map((f) => {
            const active = selectedDays === f.days;
            return (
              <button
                key={f.days}
                type="button"
                disabled={loading}
                onClick={() => void handleRangeChange(f.days)}
                className={`min-h-[36px] cursor-pointer rounded-xl px-3 text-xs font-semibold transition-all ${
                  active
                    ? "bg-[#C8FF00] text-[#0E1117]"
                    : "text-[#9CA3AF] hover:text-white"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 12 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <article
              key={card.label}
              className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#9CA3AF]">
                  {card.label}
                </span>
                <Icon className="h-4 w-4 shrink-0 text-[#C8FF00]" />
              </div>
              <p
                className={`font-numeric text-2xl font-bold ${
                  card.accent ? "text-[#C8FF00]" : "text-white"
                }`}
              >
                {card.value}
              </p>
            </article>
          );
        })}
      </div>

      {/* 7 Charts + Funnel (Lazy-loaded) */}
      <LazyOverviewCharts data={data} />
    </div>
  );
}
