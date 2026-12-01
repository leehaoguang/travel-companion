"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { hasSupabase } from "@/lib/env";
import { Itinerary } from "@/lib/itinerary/schema";
import type { Json } from "@/lib/supabase/database.types";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export type SaveResult = { ok: true; id: string } | { ok: false; error: string };

/** Save an itinerary as a trip for the signed-in user (one atomic database call, RLS-protected). */
export async function saveTrip(raw: unknown): Promise<SaveResult> {
  if (!hasSupabase) return { ok: false, error: "Saving isn't set up on this server." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Please sign in to save trips." };

  const parsed = Itinerary.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That itinerary looks incomplete, so it wasn't saved." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_trip", { itinerary: parsed.data as unknown as Json });
  if (error || !data) return { ok: false, error: "Couldn't save the trip. Please try again." };

  revalidatePath("/trips");
  return { ok: true, id: data };
}

/** Delete one of your trips (RLS makes sure it's yours), then go back to the list. */
export async function deleteTrip(id: string) {
  const tripId = z.uuid().parse(id);
  const supabase = await createClient();
  await supabase.from("trips").delete().eq("id", tripId);
  revalidatePath("/trips");
  redirect("/trips");
}
