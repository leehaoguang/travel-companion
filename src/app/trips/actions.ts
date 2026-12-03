"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { hasSupabase } from "@/lib/env";
import { Preferences } from "@/lib/group/preferences";
import { Itinerary } from "@/lib/itinerary/schema";
import { backfillTripEmbeddings } from "@/lib/memory/trip-search";
import { getRate, round2, UnsupportedCurrencyError } from "@/lib/money/fx";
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

  // Phase 6: make it findable by meaning ("temples", "street food") on My trips.
  after(() => backfillTripEmbeddings(supabase, 3).catch(() => 0));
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

// ---------------------------------------------------------------------------
// Phase 2: plan together
// ---------------------------------------------------------------------------

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Owner creates a 14-day invite link. RLS only lets the owner insert invites. */
export async function createInvite(tripId: string): Promise<ActionResult<string>> {
  const id = z.uuid().safeParse(tripId);
  if (!id.success) return { ok: false, error: "Unknown trip." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("trip_invites").insert({ trip_id: id.data }).select("token").single();
  if (error || !data) return { ok: false, error: "Only the trip owner can invite people." };
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  return { ok: true, data: `${origin}/join/${data.token}` };
}

/** Accept an invite link, then open the trip. */
export async function joinTrip(token: string) {
  const t = z.uuid().parse(token);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("join_trip", { p_token: t });
  if (error || !data) redirect(`/join/${t}?error=1`);
  revalidatePath("/trips");
  redirect(`/trips/${data}`);
}

/** Owner removes someone, or a member leaves (userId = themselves). RLS enforces who can do what. */
export async function removeMember(tripId: string, userId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("trip_members")
    .delete({ count: "exact" })
    .eq("trip_id", z.uuid().parse(tripId))
    .eq("user_id", z.uuid().parse(userId));
  if (error || !count) return { ok: false, error: "That person couldn't be removed." };
  return { ok: true, data: undefined };
}

const NewExpense = z.object({
  tripId: z.uuid(),
  description: z.string().trim().min(1).max(120),
  category: z.enum(["food", "transport", "stay", "activity", "shopping", "other"]),
  amount: z.number().positive().max(10_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  paidBy: z.uuid(),
  splitBetween: z.array(z.uuid()).min(1).max(50),
  spentOn: z.iso.date(),
});
export type NewExpense = z.infer<typeof NewExpense>;

/** Add a shared expense, converting it to the trip's currency with today's ECB rate. */
export async function addExpense(raw: NewExpense): Promise<ActionResult> {
  const parsed = NewExpense.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Please check the amount, payer and who it's split between." };
  const e = parsed.data;
  const supabase = await createClient();

  const { data: trip } = await supabase.from("trips").select("budget_currency").eq("id", e.tripId).single();
  if (!trip) return { ok: false, error: "You're not a member of this trip." };
  const tripCurrency = trip.budget_currency ?? e.currency;

  let rate: number;
  try {
    rate = await getRate(e.currency, tripCurrency);
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof UnsupportedCurrencyError
          ? `Can't convert ${e.currency} to ${tripCurrency} automatically. Enter it in ${tripCurrency} instead.`
          : "Couldn't get today's exchange rate. Please try again.",
    };
  }

  const { error } = await supabase.from("expenses").insert({
    trip_id: e.tripId,
    description: e.description,
    category: e.category,
    amount: round2(e.amount),
    currency: e.currency,
    amount_trip: Math.max(0.01, round2(e.amount * rate)),
    fx_rate: rate,
    paid_by: e.paidBy,
    split_between: [...new Set(e.splitBetween)],
    spent_on: e.spentOn,
  });
  if (error) return { ok: false, error: "Couldn't add that expense (everyone involved must be on the trip)." };
  return { ok: true, data: undefined };
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("expenses").delete({ count: "exact" }).eq("id", z.uuid().parse(id));
  if (error || !count) return { ok: false, error: "Only the person who added it, or the trip owner, can delete it." };
  return { ok: true, data: undefined };
}

// ---------------------------------------------------------------------------
// Phase 4: fair group planning
// ---------------------------------------------------------------------------

/** Save my taste-quiz answers for a trip (RLS: members only, and only for themselves). */
export async function savePreferences(tripId: string, raw: Preferences): Promise<ActionResult> {
  const id = z.uuid().safeParse(tripId);
  const prefs = Preferences.safeParse(raw);
  if (!id.success || !prefs.success) return { ok: false, error: "Please check your answers." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Please sign in." };
  const p = prefs.data;
  const supabase = await createClient();
  const { error } = await supabase.from("trip_preferences").upsert(
    {
      trip_id: id.data,
      user_id: user.id,
      pace: p.pace,
      daily_budget: p.dailyBudget,
      interests: p.interests,
      dealbreakers: [...new Set(p.dealbreakers)],
      updated_at: new Date().toISOString(),
    },
    { onConflict: "trip_id,user_id" },
  );
  if (error) return { ok: false, error: "Couldn't save your answers." };
  return { ok: true, data: undefined };
}

/** Owner applies a suggested plan. The plan is validated here, then replaced atomically in SQL. */
export async function applyProposal(id: string): Promise<ActionResult> {
  const pid = z.uuid().safeParse(id);
  if (!pid.success) return { ok: false, error: "Unknown suggestion." };
  const supabase = await createClient();
  const { data: row } = await supabase.from("trip_proposals").select("trip_id, itinerary").eq("id", pid.data).single();
  if (!row || !Itinerary.safeParse(row.itinerary).success) return { ok: false, error: "That suggestion is broken." };
  const { error } = await supabase.rpc("apply_proposal", { p_id: pid.data });
  if (error) return { ok: false, error: "Only the trip owner can apply suggestions." };
  // The plan changed: refresh its search embedding.
  await supabase.from("trips").update({ embedding: null }).eq("id", row.trip_id);
  after(() => backfillTripEmbeddings(supabase, 1).catch(() => 0));
  revalidatePath(`/trips/${row.trip_id}`);
  return { ok: true, data: undefined };
}

export async function dismissProposal(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("trip_proposals")
    .update({ status: "dismissed" }, { count: "exact" })
    .eq("id", z.uuid().parse(id));
  if (error || !count) return { ok: false, error: "Only the person who asked, or the owner, can dismiss it." };
  return { ok: true, data: undefined };
}
