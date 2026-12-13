"use client";

export interface OverviewAnalyticsData {
  kpis: {
    total_users: number;
    new_users_today: number;
    dau: number;
    wau: number;
    mau: number;
    total_pro: number;
    active_subscriptions: number;
    total_revenue: number;
    completed_workouts: number;
    avg_program_completion: number;
    free_to_pro_rate: number;
    churn_rate: number;
  };
  charts: {
    user_growth: Array<{ date: string; count: number }>;
    monthly_revenue: Array<{ month: string; amount: number }>;
    free_vs_pro: { free: number; pro: number };
    top_programs: Array<{ title: string; count: number }>;
    daily_workouts: Array<{ date: string; count: number }>;
    retention: { day1: number; day7: number; day30: number };
    program_completion: Array<{ title: string; rate: number }>;
  };
  funnel: {
    landing_view: number;
    onboarding_start: number;
    onboarding_complete: number;
    account_created: number;
    pricing_view: number;
    pro_subscribed: number;
  };
}

function EmptyChart({ message = "لا توجد بيانات كافية بعد" }: { message?: string }) {
  return (
    <div className="flex h-36 items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#0E1117]/70 text-xs text-[#9CA3AF]">
      {message}
    </div>
  );
}

function BarSeriesCard({
  title,
  items,
  unit = "",
}: {
  title: string;
  items: Array<{ label: string; value: number }>;
  unit?: string;
}) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
      <h3 className="font-heading mb-4 text-sm font-bold text-white">{title}</h3>
      {items.length === 0 ? (
        <EmptyChart />
      ) : (
        <div className="space-y-2.5">
          {items.slice(-10).map((item) => {
            const widthPct = Math.max(4, Math.round((item.value / maxVal) * 100));
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate text-[#9CA3AF]">{item.label}</span>
                  <span className="font-numeric font-bold text-white">
                    {item.value}
                    {unit ? ` ${unit}` : ""}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#0E1117]">
                  <div
                    className="h-full rounded-full bg-[#C8FF00]"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function OverviewCharts({
  data,
}: {
  data: OverviewAnalyticsData;
}) {
  const { charts, funnel } = data;
  const totalSplit = Math.max(
    1,
    charts.free_vs_pro.free + charts.free_vs_pro.pro
  );
  const proPercent = Math.round((charts.free_vs_pro.pro / totalSplit) * 100);
  const freePercent = 100 - proPercent;

  const funnelSteps = [
    { key: "landing_view", label: "زيارة الصفحة الرئيسية", count: funnel.landing_view },
    {
      key: "onboarding_start",
      label: "بدء اختبار التخصيص",
      count: funnel.onboarding_start,
    },
    {
      key: "onboarding_complete",
      label: "إكمال الاختبار",
      count: funnel.onboarding_complete,
    },
    {
      key: "account_created",
      label: "إنشاء الحساب",
      count: funnel.account_created,
    },
    {
      key: "pricing_view",
      label: "الوصول إلى صفحة الأسعار",
      count: funnel.pricing_view,
    },
    {
      key: "pro_subscribed",
      label: "الاشتراك في PRO",
      count: funnel.pro_subscribed,
    },
  ];
  const funnelMax = Math.max(1, ...funnelSteps.map((s) => s.count));

  return (
    <div className="space-y-5">
      {/* 7 Charts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. User Growth */}
        <BarSeriesCard
          title="1. نمو المستخدمين"
          items={charts.user_growth.map((d) => ({
            label: d.date,
            value: d.count,
          }))}
          unit="مستخدم"
        />

        {/* 2. Monthly Revenue */}
        <BarSeriesCard
          title="2. الإيرادات الشهرية"
          items={charts.monthly_revenue.map((m) => ({
            label: m.month,
            value: Number(m.amount),
          }))}
          unit="ر.س"
        />

        {/* 3. Free vs PRO */}
        <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h3 className="font-heading mb-4 text-sm font-bold text-white">
            3. مقارنة مستخدمي Free و PRO
          </h3>
          {charts.free_vs_pro.free === 0 && charts.free_vs_pro.pro === 0 ? (
            <EmptyChart />
          ) : (
            <div className="space-y-4">
              <div className="flex h-6 w-full overflow-hidden rounded-full bg-[#0E1117]">
                <div
                  className="bg-[#C8FF00] transition-all"
                  style={{ width: `${proPercent}%` }}
                />
                <div
                  className="bg-white/25 transition-all"
                  style={{ width: `${freePercent}%` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-2xl bg-[#0E1117] p-3">
                  <p className="text-[#9CA3AF]">مشتركو PRO</p>
                  <p className="font-numeric mt-1 text-lg font-bold text-[#C8FF00]">
                    {charts.free_vs_pro.pro} ({proPercent}%)
                  </p>
                </div>
                <div className="rounded-2xl bg-[#0E1117] p-3">
                  <p className="text-[#9CA3AF]">مستخدمو Free</p>
                  <p className="font-numeric mt-1 text-lg font-bold text-white">
                    {charts.free_vs_pro.free} ({freePercent}%)
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 4. Top Programs */}
        <BarSeriesCard
          title="4. أكثر البرامج استخداماً"
          items={charts.top_programs.map((p) => ({
            label: p.title,
            value: p.count,
          }))}
          unit="مشترك"
        />

        {/* 5. Daily Completed Workouts */}
        <BarSeriesCard
          title="5. التمارين المكتملة يومياً"
          items={charts.daily_workouts.map((d) => ({
            label: d.date,
            value: d.count,
          }))}
          unit="تمرين"
        />

        {/* 6. Retention */}
        <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
          <h3 className="font-heading mb-4 text-sm font-bold text-white">
            6. معدل الاحتفاظ بالمستخدمين (Retention)
          </h3>
          <div className="grid grid-cols-3 gap-3 text-center">
            {[
              { label: "اليوم 1", val: charts.retention.day1 },
              { label: "اليوم 7", val: charts.retention.day7 },
              { label: "اليوم 30", val: charts.retention.day30 },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl bg-[#0E1117] p-4">
                <p className="text-xs text-[#9CA3AF]">{item.label}</p>
                <p className="font-numeric mt-2 text-2xl font-bold text-[#C8FF00]">
                  {item.val}%
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 7. Program Completion Rates */}
        <div className="lg:col-span-2">
          <BarSeriesCard
            title="7. معدل إكمال البرامج التدريبية (%)"
            items={charts.program_completion.map((p) => ({
              label: p.title,
              value: Number(p.rate),
            }))}
            unit="%"
          />
        </div>
      </div>

      {/* Funnel Analysis */}
      <section className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5">
        <div className="mb-4 space-y-1">
          <h3 className="font-heading text-base font-bold text-white">
            تحليل مسار التحويل (Funnel)
          </h3>
          <p className="text-xs text-[#9CA3AF]">
            تتبع فعلي لرحلة الزائر من صفحة الهبوط حتى الاشتراك في PRO.
          </p>
        </div>

        <div className="space-y-3">
          {funnelSteps.map((step, index) => {
            const widthPct =
              step.count > 0
                ? Math.max(5, Math.round((step.count / funnelMax) * 100))
                : 0;
            const prevCount = index > 0 ? funnelSteps[index - 1].count : null;
            const stepConv =
              prevCount && prevCount > 0
                ? `${Math.round((step.count / prevCount) * 100)}%`
                : null;

            return (
              <div key={step.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    {index + 1}. {step.label}
                  </span>
                  <div className="font-numeric flex items-center gap-2">
                    {stepConv && (
                      <span className="rounded-md bg-[#0E1117] px-2 py-0.5 text-[11px] text-[#9CA3AF]">
                        تحويل {stepConv}
                      </span>
                    )}
                    <span className="font-bold text-[#C8FF00]">
                      {step.count}
                    </span>
                  </div>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#0E1117]">
                  <div
                    className="h-full rounded-full bg-[#C8FF00] transition-all duration-300"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
