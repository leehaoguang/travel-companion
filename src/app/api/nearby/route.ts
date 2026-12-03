import { z } from "zod";
import { findNearby } from "@/lib/live/nearby";
import { checkHealthLimit } from "@/lib/ratelimit";
import { getCurrentUser } from "@/lib/supabase/server";

export const maxDuration = 30;

const Body = z.object({
  kind: z.enum(["food", "indoor"]),
  center: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  /** the traveller's local date and time (their phone's clock) */
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullish(),
  vegetarian: z.boolean().optional(),
});

/** Phase 5: real places near a point that are open now (OpenStreetMap). Used by "Hungry now" and "It's raining". */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });

  const user = await getCurrentUser();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limit = await checkHealthLimit(user?.id ?? ip);
  if (!limit.ok) return Response.json({ error: limit.reason }, { status: 429 });

  const { kind, center, ...rest } = parsed.data;
  try {
    const places = await findNearby(kind, center, rest);
    return Response.json({ places });
  } catch {
    return Response.json({ error: "The free map search is busy. Try again in a moment." }, { status: 503 });
  }
}
