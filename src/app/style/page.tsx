import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { StyleView } from "@/components/style/style-view";
import { Skeleton } from "@/components/ui/skeleton";
import { styleSummary } from "@/lib/memory/learn";
import { loadMemories, memoryEnabled, syncMemories } from "@/lib/memory/sync";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your travel style" };

export default function StylePage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold">Your travel style</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          What the planner has learned from your trips, votes and quiz answers. It uses this to personalise new plans.
          Only you can see it, and you can remove anything.
        </p>
        <Suspense fallback={<Skeleton className="mt-6 h-64 w-full" />}>
          <Style />
        </Suspense>
      </main>
    </>
  );
}

async function Style() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/style");
  const db = await createClient();
  const enabled = await memoryEnabled(db, user.id);
  if (enabled) await syncMemories(db, user.id).catch(() => {});
  const memories = (await loadMemories(db, user.id)).filter((m) => !m.dismissed);
  return (
    <StyleView
      enabled={enabled}
      summary={styleSummary(memories)}
      memories={memories.map((m) => ({ id: m.id, kind: m.kind, text: m.text, source: m.source }))}
    />
  );
}
