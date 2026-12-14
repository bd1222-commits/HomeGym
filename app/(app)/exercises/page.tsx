import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ExerciseLibraryClient } from "@/components/ExerciseLibraryClient";
import { SubscriptionPaywall } from "@/components/SubscriptionPaywall";
import { getServerSubscriptionAccess } from "@/lib/subscriptions-server";
import { createClient } from "@/lib/supabase/server";
import { batchSignTrainingVideos } from "@/lib/training/storage";
import type { Exercise } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مكتبة التمارين | HomeGym",
  description: "استعرض التمارين المنشورة حسب الفئة والعضلة والمستوى وتعليمات السلامة.",
};

export default async function ExercisesPage() {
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
    .from("exercises")
    .select("*")
    .eq("status", "published")
    .eq("is_published", true)
    .is("archived_at", null)
    .not("category", "in", '("warmup","cooldown")')
    .order("order_index", { ascending: true });

  const exercises = (data ?? []) as Exercise[];

  // Batch-sign ONLY approved Supabase Storage training videos
  const approvedPaths = exercises
    .filter((ex) => ex.video_status === "approved" && ex.video_storage_path)
    .map((ex) => ex.video_storage_path as string);

  const signedMap = await batchSignTrainingVideos(supabase, approvedPaths, 7200);
  const signedVideoRecord = Object.fromEntries(signedMap.entries());

  return (
    <ExerciseLibraryClient
      exercises={exercises}
      signedVideoRecord={signedVideoRecord}
    />
  );
}
