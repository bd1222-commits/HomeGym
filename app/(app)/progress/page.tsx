import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProgressTrackerClient } from "@/components/ProgressTrackerClient";
import { SubscriptionPaywall } from "@/components/SubscriptionPaywall";
import { getServerSubscriptionAccess } from "@/lib/subscriptions-server";
import { createClient } from "@/lib/supabase/server";
import type { BodyMeasurement } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "متابعة التقدم الشخصي | HomeGym",
  description: "تسجيل الوزن والقياسات الخاصة بشكل سري وآمن.",
};

export default async function ProgressPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const { access, displayName } = await getServerSubscriptionAccess(
    supabase,
    user.id
  );
  if (access.isLocked) {
    return (
      <SubscriptionPaywall
        userId={user.id}
        userEmail={user.email ?? null}
        userName={displayName}
      />
    );
  }

  const { data } = await supabase
    .from("body_measurements")
    .select("*")
    .eq("user_id", user.id)
    .order("recorded_at", { ascending: false })
    .limit(100);

  return (
    <ProgressTrackerClient
      userId={user.id}
      initialMeasurements={(data ?? []) as BodyMeasurement[]}
    />
  );
}
