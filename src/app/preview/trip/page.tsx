import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { TripView } from "@/components/trips/trip-view";
import { DEMO_EXPENSES, DEMO_ITINERARY, DEMO_MEMBERS, DEMO_PREFS, DEMO_VOTES } from "./demo-data";

// Test-only page: renders the shared-trip workspace with sample data, no sign-in, no Realtime.
// Disabled unless ENABLE_PREVIEW_ROUTES=1 (set by Playwright and the screenshot script, never in production).
export default function TripPreviewPage() {
  return (
    <div className="flex h-dvh flex-col">
      <SiteHeader />
      <Suspense fallback={<div className="flex-1" />}>
        <Preview />
      </Suspense>
    </div>
  );
}

async function Preview() {
  await connection(); // decide at request time, not build time
  if (process.env.ENABLE_PREVIEW_ROUTES !== "1") notFound();
  return (
    <TripView
      id="00000000-0000-0000-0000-000000000000"
      itinerary={DEMO_ITINERARY}
      me={DEMO_MEMBERS[0].userId}
      isOwner
      initialMembers={DEMO_MEMBERS}
      initialExpenses={DEMO_EXPENSES}
      initialVotes={DEMO_VOTES}
      initialPrefs={DEMO_PREFS}
      demo
    />
  );
}
