import type { Metadata } from "next";
import { Planner } from "@/components/planner/planner";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = { title: "Plan a trip" };

export default function PlanPage() {
  return (
    <div className="flex h-dvh flex-col">
      <SiteHeader />
      <Planner />
    </div>
  );
}
