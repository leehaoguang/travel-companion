import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PublicTripView } from "@/components/share/public-trip";
import { SiteHeader } from "@/components/site-header";
import { publicJournal, publicSnapshot } from "@/lib/share/snapshot";
import { DEMO_ITINERARY, DEMO_JOURNAL } from "../trip/demo-data";

// Test-only: the public trip page with sample data (no database). Disabled unless ENABLE_PREVIEW_ROUTES=1.
export default function PublicPreviewPage() {
  return (
    <>
      <SiteHeader />
      <Suspense fallback={<div className="flex-1" />}>
        <Preview />
      </Suspense>
    </>
  );
}

async function Preview() {
  await connection();
  if (process.env.ENABLE_PREVIEW_ROUTES !== "1") notFound();
  return (
    <PublicTripView
      preview
      trip={{
        slug: "kyoto-with-friends-demo01",
        itinerary: publicSnapshot(DEMO_ITINERARY),
        journal: publicJournal(DEMO_JOURNAL),
        publishedAt: "2027-05-20T00:00:00.000Z",
        copies: 3,
      }}
    />
  );
}
