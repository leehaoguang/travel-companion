import type { SupabaseClient } from "@supabase/supabase-js";
import { embedTexts, toPgVector } from "../ai/embed";
import type { Database } from "../supabase/database.types";

/** Phase 6 · "search your trips by meaning": each trip is embedded from its title, days and stops. */
type Db = SupabaseClient<Database>;
type TripText = {
  title: string;
  destination: string | null;
  days: { title: string | null; places: { name: string; category: string | null }[] }[];
};

export function tripText(t: TripText) {
  return [
    `${t.title}. ${t.destination ?? ""}`,
    ...t.days.map(
      (d) => `${d.title ?? ""}: ${d.places.map((p) => `${p.name}${p.category ? ` (${p.category})` : ""}`).join(", ")}`,
    ),
  ]
    .join("\n")
    .slice(0, 4000);
}

/** Embed trips that don't have an embedding yet (new trips, or trips saved before Phase 6). */
export async function backfillTripEmbeddings(db: Db, limit = 10) {
  const { data } = await db
    .from("trips")
    .select("id, title, destination, trip_days(summary, places(name, category))")
    .is("embedding", null)
    .limit(limit);
  if (!data?.length) return 0;
  const texts = data.map((t) =>
    tripText({
      title: t.title,
      destination: t.destination,
      days: (
        t.trip_days as unknown as { summary: string | null; places: { name: string; category: string | null }[] }[]
      ).map((d) => ({ title: d.summary, places: d.places })),
    }),
  );
  const vectors = await embedTexts(texts);
  if (!vectors) return 0;
  await Promise.all(
    data.map((t, i) => db.rpc("set_trip_embedding", { p_trip: t.id, p_embedding: toPgVector(vectors[i]) })),
  );
  return data.length;
}

/** Trip ids best matching the query, most similar first. Null when search isn't available (no AI key). */
export async function searchTrips(db: Db, query: string): Promise<{ id: string; similarity: number }[] | null> {
  await backfillTripEmbeddings(db).catch(() => 0);
  const [q] = (await embedTexts([query.slice(0, 300)], "RETRIEVAL_QUERY")) ?? [];
  if (!q) return null;
  const { data } = await db.rpc("search_trips", { query_embedding: toPgVector(q), match_count: 20 });
  const rows = data ?? [];
  if (!rows.length) return [];
  // Keep clear matches: above an absolute floor, and close to the best one.
  const best = rows[0].similarity;
  return rows.filter((r) => r.similarity >= 0.45 && r.similarity >= best - 0.12);
}
