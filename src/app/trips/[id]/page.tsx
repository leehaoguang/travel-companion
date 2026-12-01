import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { SiteHeader } from "@/components/site-header";
import { TripView } from "@/components/trips/trip-view";
import { Itinerary } from "@/lib/itinerary/schema";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Trip" };

export default function TripPage({ params }: PageProps<"/trips/[id]">) {
  return (
    <div className="flex h-dvh flex-col">
      <SiteHeader />
      <Suspense fallback={<div className="flex-1 animate-pulse bg-muted/40" />}>
        <SavedTrip params={params} />
      </Suspense>
    </div>
  );
}

async function SavedTrip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_trip", { trip_id: id });
  const parsed = Itinerary.safeParse(data);
  if (!data || !parsed.success) notFound();

  return <TripView id={id} itinerary={parsed.data} />;
}
