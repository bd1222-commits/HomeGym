"use client";

import { useEffect, useRef } from "react";
import { trackAnalyticsEvent, type AnalyticsEventName } from "@/lib/analytics";

export function AnalyticsPageTracker({
  eventName,
  metadata,
}: {
  eventName: AnalyticsEventName;
  metadata?: Record<string, unknown>;
}) {
  const firedRef = useRef(false);

  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    trackAnalyticsEvent(eventName, metadata);
  }, [eventName, metadata]);

  return null;
}
