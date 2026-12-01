import { z } from "zod";
import { Itinerary } from "@/lib/itinerary/schema";
import { checkHealthLimit } from "@/lib/ratelimit";
import { checkItinerary } from "@/lib/reality/check";
import { getCurrentUser } from "@/lib/supabase/server";

export const maxDuration = 30;

const Body = z.object({ itinerary: Itinerary });

/** Trip health check: opening hours, travel times, holidays and weather for an itinerary. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid itinerary" }, { status: 400 });

  const user = await getCurrentUser();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limit = await checkHealthLimit(user?.id ?? ip);
  if (!limit.ok) return Response.json({ error: limit.reason }, { status: 429 });

  const report = await checkItinerary(parsed.data.itinerary);
  return Response.json(report);
}
