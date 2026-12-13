import {
  SubscriptionsManagerClient,
  type EnrichedSubscription,
  type EnrichedSubscriptionHistory,
} from "@/components/admin/SubscriptionsManagerClient";
import { requireAdminServer } from "@/lib/admin/auth";
import type { Subscription, SubscriptionHistory } from "@/types/database";

export const dynamic = "force-dynamic";

function getIsoWindowBounds() {
  const now = Date.now();
  return {
    nowIso: new Date(now).toISOString(),
    soonIso: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

export default async function AdminSubscriptionsPage() {
  const { supabase } = await requireAdminServer(["super_admin"]);

  const { nowIso, soonIso } = getIsoWindowBounds();

  const [
    { data: subRows, count },
    { count: activeCount },
    { count: expiringSoonCount },
    { data: historyRows },
  ] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(0, 19),
    supabase
      .from("subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("status", "active"),
    supabase
      .from("subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("status", "active")
      .gte("expires_at", nowIso)
      .lte("expires_at", soonIso),
    supabase
      .from("subscription_history")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const subs = (subRows ?? []) as Subscription[];
  const hist = (historyRows ?? []) as SubscriptionHistory[];

  const profileIds = Array.from(
    new Set([
      ...subs.map((s) => s.user_id),
      ...hist.flatMap((h) =>
        [h.user_id, h.changed_by].filter((v): v is string => Boolean(v))
      ),
    ])
  );

  const nameMap = new Map<string, string | null>();
  if (profileIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", profileIds);
    for (const p of profiles ?? []) {
      nameMap.set(p.id, p.display_name);
    }
  }

  const initialSubscriptions: EnrichedSubscription[] = subs.map((s) => ({
    ...s,
    user_display_name: nameMap.get(s.user_id) ?? null,
  }));

  const initialHistory: EnrichedSubscriptionHistory[] = hist.map((h) => ({
    ...h,
    user_display_name: nameMap.get(h.user_id) ?? null,
    changed_by_name: h.changed_by ? nameMap.get(h.changed_by) ?? null : null,
  }));

  return (
    <SubscriptionsManagerClient
      initialSubscriptions={initialSubscriptions}
      initialTotal={count ?? 0}
      initialHistory={initialHistory}
      activeCount={activeCount ?? 0}
      expiringSoonCount={expiringSoonCount ?? 0}
    />
  );
}
