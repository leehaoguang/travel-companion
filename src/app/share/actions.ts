"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Itinerary } from "@/lib/itinerary/schema";
import type { Journal } from "@/lib/journal/write";
import { checkChatLimit } from "@/lib/ratelimit";
import { moderate, PROBLEM_LABELS } from "@/lib/share/moderate";
import { publicJournal, publicSnapshot, publicTexts, slugFor } from "@/lib/share/snapshot";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export type ShareResult = { ok: true; slug: string } | { ok: false; error: string };

/**
 * Publish (or update) a trip's public page. Only the owner can. The page is a moderated snapshot:
 * later edits don't appear until the owner presses "Update public page" again.
 */
export async function publishTrip(tripId: string, includeJournal: boolean): Promise<ShareResult> {
  const id = z.uuid().safeParse(tripId);
  if (!id.success) return { ok: false, error: "Unknown trip." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Please sign in." };
  const h = await headers();
  const limit = await checkChatLimit({
    userId: user.id,
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local",
  });
  if (!limit.ok) return { ok: false, error: limit.reason };

  const db = await createClient();
  const [trip, journalRow, existing] = await Promise.all([
    db.rpc("get_trip", { trip_id: id.data }),
    includeJournal ? db.from("trip_journals").select("content").eq("trip_id", id.data).maybeSingle() : null,
    db.from("trip_shares").select("slug").eq("trip_id", id.data).maybeSingle(),
  ]);
  const ownerId = (trip.data as { ownerId?: string } | null)?.ownerId;
  const it = Itinerary.safeParse(trip.data);
  if (!it.success || ownerId !== user.id) return { ok: false, error: "Only the trip owner can share it publicly." };

  const snapshot = publicSnapshot(it.data);
  const journal = journalRow?.data?.content ? publicJournal(journalRow.data.content as unknown as Journal) : null;

  let verdict: Awaited<ReturnType<typeof moderate>>;
  try {
    verdict = await moderate(publicTexts(snapshot, journal));
  } catch {
    return { ok: false, error: "We couldn't check the page right now, so it wasn't published. Please try again." };
  }
  if (!verdict.allowed) {
    const what = verdict.problems.map((p) => PROBLEM_LABELS[p]).join(", ");
    return {
      ok: false,
      error: `This can't be shared publicly: it seems to contain ${what}. ${verdict.explanation}`.trim(),
    };
  }

  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "Sharing isn't set up on this server." };
  const slug = existing.data?.slug ?? slugFor(snapshot.title);
  const { error } = await admin.from("trip_shares").upsert(
    {
      slug,
      trip_id: id.data,
      snapshot: snapshot as unknown as NonNullable<Json>,
      journal: journal as unknown as Json,
      title: snapshot.title,
      destination: snapshot.destination,
      days: snapshot.days.length,
      published_at: new Date().toISOString(),
    },
    { onConflict: "trip_id" },
  );
  if (error) return { ok: false, error: "Couldn't publish the page. Please try again." };
  revalidatePath(`/t/${slug}`);
  revalidatePath("/explore");
  return { ok: true, slug };
}

/** Take the public page down (RLS: owner only). Copies people already made are theirs to keep. */
export async function unpublishTrip(tripId: string): Promise<{ ok: boolean; error?: string }> {
  const db = await createClient();
  const { data } = await db.from("trip_shares").select("slug").eq("trip_id", z.uuid().parse(tripId)).maybeSingle();
  const { error, count } = await db.from("trip_shares").delete({ count: "exact" }).eq("trip_id", tripId);
  if (error || !count) return { ok: false, error: "Only the trip owner can stop sharing." };
  if (data?.slug) revalidatePath(`/t/${data.slug}`);
  revalidatePath("/explore");
  return { ok: true };
}

/** Copy a public trip into your own trips (without dates), then open it. */
export async function copyTrip(slug: string) {
  const s = z
    .string()
    .regex(/^[a-z0-9-]{6,80}$/)
    .parse(slug);
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/t/${s}`)}`);
  const db = await createClient();
  const { data: share } = await db.from("trip_shares").select("snapshot").eq("slug", s).maybeSingle();
  const it = Itinerary.safeParse(share?.snapshot);
  if (!it.success) redirect(`/t/${s}?copy=failed`);
  const copy = { ...it.data, startDate: null, title: it.data.title.slice(0, 100) };
  const { data: newId, error } = await db.rpc("save_trip", { itinerary: copy as unknown as Json });
  if (error || !newId) redirect(`/t/${s}?copy=failed`);
  await db.from("trip_copies").upsert({ slug: s }, { onConflict: "slug,user_id", ignoreDuplicates: true });
  revalidatePath("/trips");
  redirect(`/trips/${newId}?copied=1`);
}
