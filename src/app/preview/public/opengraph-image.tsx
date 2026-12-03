import { notFound } from "next/navigation";
import { connection } from "next/server";
import { tripCard } from "@/app/t/[slug]/opengraph-image";
import { publicSnapshot } from "@/lib/share/snapshot";
import { DEMO_ITINERARY } from "../trip/demo-data";

// Test-only: the link-preview image for the demo public page.
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  await connection();
  if (process.env.ENABLE_PREVIEW_ROUTES !== "1") notFound();
  return tripCard(publicSnapshot(DEMO_ITINERARY));
}
