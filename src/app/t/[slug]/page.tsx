import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PublicTripView } from "@/components/share/public-trip";
import { SiteHeader } from "@/components/site-header";
import { getPublicTrip, SITE_URL } from "@/lib/share/public";

export async function generateMetadata({ params }: PageProps<"/t/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const trip = await getPublicTrip(slug);
  if (!trip) return { title: "Trip not found", robots: { index: false } };
  const it = trip.itinerary;
  const description = `A ${it.days.length}-day plan for ${it.destination}: ${it.days
    .flatMap((d) => d.places.map((p) => p.name))
    .slice(0, 6)
    .join(", ")}. Copy it and make it yours.`;
  const url = `${SITE_URL}/t/${slug}`;
  return {
    title: it.title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "article", title: it.title, description, url, siteName: "Travel Companion" },
    twitter: { card: "summary_large_image", title: it.title, description },
  };
}

export default function PublicTripPage({ params, searchParams }: PageProps<"/t/[slug]">) {
  return (
    <>
      <SiteHeader />
      <Suspense fallback={<div className="flex-1 animate-pulse bg-muted/40" />}>
        <Trip params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Trip({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const trip = await getPublicTrip(slug);
  if (!trip) notFound();
  return (
    <>
      {sp.copy === "failed" && (
        <p className="bg-destructive/10 px-4 py-2 text-center text-sm text-destructive">
          Couldn&apos;t copy the trip. Please try again.
        </p>
      )}
      <PublicTripView trip={trip} />
    </>
  );
}
