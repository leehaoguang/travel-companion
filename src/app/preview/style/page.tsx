import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { StyleView } from "@/components/style/style-view";
import { styleSummary } from "@/lib/memory/learn";
import { DEMO_MEMORIES } from "../trip/demo-data";

// Test-only: the Travel style page with sample memories (no sign-in). Disabled unless ENABLE_PREVIEW_ROUTES=1.
export default function StylePreviewPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold">Your travel style</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          What the planner has learned from your trips, votes and quiz answers. It uses this to personalise new plans.
          Only you can see it, and you can remove anything.
        </p>
        <Suspense fallback={null}>
          <Preview />
        </Suspense>
      </main>
    </>
  );
}

async function Preview() {
  await connection();
  if (process.env.ENABLE_PREVIEW_ROUTES !== "1") notFound();
  return (
    <StyleView
      enabled
      summary={styleSummary(DEMO_MEMORIES)}
      memories={DEMO_MEMORIES.map((m, i) => ({ ...m, id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}` }))}
    />
  );
}
