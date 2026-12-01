"use client";

import { useEffect, useState } from "react";
import type { Itinerary } from "@/lib/itinerary/schema";
import type { HealthReport } from "@/lib/reality/schema";

/** Runs the trip health check whenever the itinerary changes (cancelling any check still in flight). */
export function useHealthCheck(itinerary: Itinerary | null) {
  const [report, setReport] = useState<HealthReport | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setReport(null);
    if (!itinerary) return;
    const ctrl = new AbortController();
    setChecking(true);
    fetch("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itinerary }),
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((r: HealthReport | null) => {
        if (!ctrl.signal.aborted) setReport(r);
      })
      .catch(() => {})
      .finally(() => {
        if (!ctrl.signal.aborted) setChecking(false);
      });
    return () => ctrl.abort();
  }, [itinerary]);

  return { report, checking };
}
