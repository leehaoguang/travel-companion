import { createClient } from "@supabase/supabase-js";
import { cache } from "react";
import { supabaseEnv } from "@/lib/env";
import { Itinerary } from "@/lib/itinerary/schema";
import type { Journal } from "@/lib/journal/write";
import type { Database } from "@/lib/supabase/database.types";

/** Phase 6 · read public trip pages without cookies or sign-in (the "anyone reads public trips" policy). */
export function publicClient() {
  if (!supabaseEnv.url || !supabaseEnv.key) return null;
  return createClient<Database>(supabaseEnv.url, supabaseEnv.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type PublicTrip = {
  slug: string;
  itinerary: Itinerary;
  journal: Journal | null;
  publishedAt: string;
  copies: number;
};

/** One public trip by its link, or null. Cached per request (the page and its metadata both need it). */
export const getPublicTrip = cache(async (slug: string): Promise<PublicTrip | null> => {
  if (!/^[a-z0-9-]{6,80}$/.test(slug)) return null;
  const db = publicClient();
  if (!db) return null;
  const [{ data }, copies] = await Promise.all([
    db.from("trip_shares").select("slug, snapshot, journal, published_at").eq("slug", slug).maybeSingle(),
    db.rpc("copy_count", { p_slug: slug }),
  ]);
  const it = Itinerary.safeParse(data?.snapshot);
  if (!data || !it.success) return null;
  return {
    slug: data.slug,
    itinerary: it.data,
    journal: (data.journal as unknown as Journal | null) ?? null,
    publishedAt: data.published_at,
    copies: copies.data ?? 0,
  };
});

export async function listPublicTrips(limit = 30, query?: string) {
  const db = publicClient();
  if (!db) return [];
  const { data } = await db.rpc("list_public_trips", { p_limit: limit, p_query: query ?? "" });
  return data ?? [];
}

/** Absolute site URL for links in metadata, sitemaps and share cards. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000")
).replace(/\/$/, "");

/** schema.org structured data, so search engines understand the page is a trip itinerary. */
export function tripJsonLd(t: PublicTrip) {
  const it = t.itinerary;
  return {
    "@context": "https://schema.org",
    "@type": "TouristTrip",
    name: it.title,
    description: `${it.days.length}-day itinerary for ${it.destination}`,
    url: `${SITE_URL}/t/${t.slug}`,
    touristType: "Sightseeing",
    itinerary: {
      "@type": "ItemList",
      itemListElement: it.days
        .flatMap((d) => d.places)
        .map((p, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "TouristAttraction",
            name: p.name,
            description: p.note,
            ...(p.coords ? { geo: { "@type": "GeoCoordinates", latitude: p.coords[1], longitude: p.coords[0] } } : {}),
          },
        })),
    },
  };
}
