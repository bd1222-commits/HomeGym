"use client";

export type AnalyticsEventName =
  | "landing_view"
  | "onboarding_start"
  | "onboarding_complete"
  | "account_created"
  | "pricing_view"
  | "pro_subscribed"
  | "workout_completed"
  | "page_active";

const SESSION_KEY = "homegym_analytics_sid";

function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    const existing = window.localStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(SESSION_KEY, generated);
    return generated;
  } catch {
    return "anonymous";
  }
}

export function trackAnalyticsEvent(
  eventName: AnalyticsEventName,
  metadata?: Record<string, unknown>
): void {
  if (typeof window === "undefined") return;

  const payload = JSON.stringify({
    event_name: eventName,
    session_id: getOrCreateSessionId(),
    metadata: metadata ?? {},
  });

  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([payload], { type: "application/json" });
      const queued = navigator.sendBeacon("/api/analytics/track", blob);
      if (queued) return;
    }

    void fetch("/api/analytics/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    });
  } catch {
    // Analytics must never interrupt primary user flows
  }
}
