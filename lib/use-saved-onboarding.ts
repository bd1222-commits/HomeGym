"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  ONBOARDING_STORAGE_KEY,
  parseOnboardingAnswers,
  type OnboardingAnswers,
} from "@/lib/onboarding";

function subscribe(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const handler = (event: StorageEvent) => {
    if (!event.key || event.key === ONBOARDING_STORAGE_KEY) {
      callback();
    }
  };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

function getSnapshot(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getServerSnapshot(): string | null {
  return null;
}

export function useSavedOnboarding(): OnboardingAnswers | null {
  const raw = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return useMemo(() => parseOnboardingAnswers(raw), [raw]);
}
