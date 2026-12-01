import type { Metadata } from "next";
import { ChatPanel } from "@/components/chat/chat-panel";
import { TripMap } from "@/components/map/trip-map";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = { title: "Plan a trip" };

export default function PlanPage() {
  return (
    <div className="flex h-dvh flex-col">
      <SiteHeader />
      <main className="grid min-h-0 flex-1 grid-rows-[1fr_40%] md:grid-cols-[minmax(340px,420px)_1fr] md:grid-rows-1">
        <section className="min-h-0 border-b md:border-r md:border-b-0" aria-label="Chat">
          <ChatPanel />
        </section>
        <section className="relative min-h-0" aria-label="Map">
          <TripMap />
        </section>
      </main>
    </div>
  );
}
