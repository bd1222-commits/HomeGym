import type { Metadata } from "next";
import type { OverviewAnalyticsData } from "@/components/admin/OverviewCharts";
import { OverviewDashboardClient } from "@/components/admin/OverviewDashboardClient";
import { requireAdminServer } from "@/lib/admin/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "لوحة القيادة | HomeGym Admin",
};

const EMPTY_OVERVIEW: OverviewAnalyticsData = {
  kpis: {
    total_users: 0,
    new_users_today: 0,
    dau: 0,
    wau: 0,
    mau: 0,
    total_pro: 0,
    active_subscriptions: 0,
    total_revenue: 0,
    completed_workouts: 0,
    avg_program_completion: 0,
    free_to_pro_rate: 0,
    churn_rate: 0,
  },
  charts: {
    user_growth: [],
    monthly_revenue: [],
    free_vs_pro: { free: 0, pro: 0 },
    top_programs: [],
    daily_workouts: [],
    retention: { day1: 0, day7: 0, day30: 0 },
    program_completion: [],
  },
  funnel: {
    landing_view: 0,
    onboarding_start: 0,
    onboarding_complete: 0,
    account_created: 0,
    pricing_view: 0,
    pro_subscribed: 0,
  },
};

export default async function AdminOverviewPage() {
  const ctx = await requireAdminServer(["super_admin", "moderator"]);
  const { data } = await ctx.supabase.rpc("admin_get_overview_analytics", {
    p_days: 30,
  });

  const initialData = (data as OverviewAnalyticsData | null) ?? EMPTY_OVERVIEW;

  return <OverviewDashboardClient initialData={initialData} />;
}
