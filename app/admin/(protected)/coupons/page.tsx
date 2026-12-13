import { CouponsManagerClient } from "@/components/admin/CouponsManagerClient";
import { requireAdminServer } from "@/lib/admin/auth";
import type { Coupon } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminCouponsPage() {
  const { supabase } = await requireAdminServer(["super_admin"]);

  const { data, count } = await supabase
    .from("coupons")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(0, 19);

  return (
    <CouponsManagerClient
      initialCoupons={(data ?? []) as Coupon[]}
      initialTotal={count ?? 0}
    />
  );
}
