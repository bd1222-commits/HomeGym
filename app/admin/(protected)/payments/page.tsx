import {
  PaymentsManagerClient,
  type EnrichedPayment,
  type PaymentSummaryStats,
} from "@/components/admin/PaymentsManagerClient";
import { requireAdminServer } from "@/lib/admin/auth";
import type { PaymentRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage() {
  const { supabase } = await requireAdminServer(["super_admin"]);

  const [{ data: paymentRows, count }, { data: summaryRows }] =
    await Promise.all([
      supabase
        .from("payments")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(0, 19),
      supabase.from("payments").select("amount, status").limit(2000),
    ]);

  const rows = (paymentRows ?? []) as PaymentRecord[];
  const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
  const nameMap = new Map<string, string | null>();
  if (userIds.length > 0) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", userIds);
    for (const p of profs ?? []) {
      nameMap.set(p.id, p.display_name);
    }
  }

  const initialPayments: EnrichedPayment[] = rows.map((p) => ({
    ...p,
    user_display_name: nameMap.get(p.user_id) ?? null,
  }));

  const statsRows = (summaryRows ?? []) as Array<{
    amount: number;
    status: string;
  }>;

  const initialSummary: PaymentSummaryStats = {
    succeededTotal: statsRows
      .filter((r) => r.status === "succeeded")
      .reduce((acc, r) => acc + Number(r.amount || 0), 0),
    succeededCount: statsRows.filter((r) => r.status === "succeeded").length,
    failedCount: statsRows.filter((r) => r.status === "failed").length,
    refundedTotal: statsRows
      .filter((r) => r.status === "refunded")
      .reduce((acc, r) => acc + Number(r.amount || 0), 0),
  };

  return (
    <PaymentsManagerClient
      initialPayments={initialPayments}
      initialTotal={count ?? 0}
      initialSummary={initialSummary}
    />
  );
}
