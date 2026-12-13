"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { syncPendingOnboardingToProfile } from "@/lib/sync-onboarding";

interface OnboardingSyncProps {
  userId: string;
}

export function OnboardingSync({ userId }: OnboardingSyncProps) {
  const router = useRouter();
  const attemptedRef = useRef(false);

  useEffect(() => {
    if (attemptedRef.current) return;
    attemptedRef.current = true;

    async function syncIfPending() {
      try {
        const supabase = createClient();
        const synced = await syncPendingOnboardingToProfile(supabase, userId);
        if (synced) {
          router.refresh();
        }
      } catch {
        // Ignore silent background sync errors
      }
    }

    syncIfPending();
  }, [router, userId]);

  return null;
}
