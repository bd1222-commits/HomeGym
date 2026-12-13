import { AnalyticsPageTracker } from "@/components/AnalyticsPageTracker";
import { LandingPageView } from "@/components/LandingPageView";
import { getPublishedCmsSettings } from "@/lib/cms";

export default async function LandingPage() {
  const cms = await getPublishedCmsSettings();

  return (
    <main>
      <AnalyticsPageTracker eventName="landing_view" />
      <LandingPageView cms={cms} />
    </main>
  );
}
