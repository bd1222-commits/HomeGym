import { redirect } from "next/navigation";
import { AnalyticsPageTracker } from "@/components/AnalyticsPageTracker";
import { LandingPageView } from "@/components/LandingPageView";
import { getPublishedCmsSettings } from "@/lib/cms";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  let isAuthenticated = false;
  if (getSupabaseEnv()) {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      isAuthenticated = Boolean(user);
    } catch {
      isAuthenticated = false;
    }
  }

  if (isAuthenticated) {
    redirect("/dashboard");
  }

  const cms = await getPublishedCmsSettings();

  return (
    <main>
      <AnalyticsPageTracker eventName="landing_view" />
      <LandingPageView cms={cms} />
    </main>
  );
}
