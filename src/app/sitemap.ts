import type { MetadataRoute } from "next";
import { listPublicTrips, SITE_URL } from "@/lib/share/public";

/** Phase 6 · tells search engines which pages exist: the main pages and every public trip. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const trips = await listPublicTrips(1000).catch(() => []);
  return [
    { url: SITE_URL, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/plan`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/explore`, changeFrequency: "daily", priority: 0.8 },
    ...trips.map((t) => ({
      url: `${SITE_URL}/t/${t.slug}`,
      lastModified: new Date(t.published_at),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
