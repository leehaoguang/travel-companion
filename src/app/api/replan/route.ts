import { after } from "next/server";
import { z } from "zod";
import { groupFairness } from "@/lib/group/fairness";
import { loadGroupContext } from "@/lib/group/load";
import { replanForGroup } from "@/lib/group/run";
import { checkChatLimit } from "@/lib/ratelimit";
import type { Json } from "@/lib/supabase/database.types";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { flushTraces } from "@/lib/tracing";

// AI writes the plan (~15-30 s), then places are verified on the map (capped at 20 s).
export const maxDuration = 120;

const Body = z.object({ tripId: z.uuid(), instruction: z.string().trim().max(300).nullish() });

/**
 * Any member asks the AI for a plan that's fair to the whole group (quiz answers + votes).
 * The result is saved as a *suggestion*; only the trip owner can apply it (see apply_proposal in SQL).
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });

  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Please sign in." }, { status: 401 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limit = await checkChatLimit({ userId: user.id, ip });
  if (!limit.ok) return Response.json({ error: limit.reason }, { status: 429 });

  const supabase = await createClient();
  const ctx = await loadGroupContext(supabase, parsed.data.tripId);
  if (!ctx) return Response.json({ error: "Trip not found." }, { status: 404 });

  after(flushTraces);
  let plan: Awaited<ReturnType<typeof replanForGroup>>;
  try {
    plan = await replanForGroup(ctx.itinerary, ctx.travellers, ctx.votes, parsed.data.instruction);
  } catch {
    return Response.json(
      { error: "Our free AI models are busy right now. Please try again in a minute." },
      { status: 503 },
    );
  }

  const before = groupFairness(ctx.itinerary, ctx.travellers, ctx.downvotes).score;
  const afterScore = groupFairness(plan, ctx.travellers, ctx.downvotes).score;
  const { data, error } = await supabase
    .from("trip_proposals")
    .insert({
      trip_id: parsed.data.tripId,
      instruction: parsed.data.instruction || null,
      itinerary: plan as unknown as NonNullable<Json>,
      fairness_before: before,
      fairness_after: afterScore,
    })
    .select("*")
    .single();
  if (error || !data) return Response.json({ error: "Couldn't save the suggestion." }, { status: 500 });
  return Response.json({ proposal: data });
}
