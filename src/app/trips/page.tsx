import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { searchTrips } from "@/lib/memory/trip-search";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My trips" };

export default function TripsPage({ searchParams }: PageProps<"/trips">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold">My trips</h1>
          <Link href="/plan" className={buttonVariants({ size: "sm" })}>
            Plan a new trip
          </Link>
        </div>
        <Suspense fallback={<TripListSkeleton />}>
          <TripList searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function TripList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const q = String((await searchParams).q ?? "")
    .trim()
    .slice(0, 200);
  const supabase = await createClient();
  const { data: all } = await supabase
    .from("trips")
    .select("id, title, destination, created_at, owner_id, trip_days(count), trip_members(count)")
    .order("created_at", { ascending: false });

  // Phase 6: search by meaning (embeddings), so "noodles" finds the trip with the ramen bar.
  let trips = all;
  let searchNote: string | null = null;
  if (q && all?.length) {
    const hits = await searchTrips(supabase, q);
    if (hits === null) {
      const words = q.toLowerCase();
      trips = all.filter((t) => `${t.title} ${t.destination}`.toLowerCase().includes(words));
      searchNote = "Smart search is unavailable right now, so this matched words only.";
    } else {
      const rank = new Map(hits.map((h, i) => [h.id, i]));
      trips = all.filter((t) => rank.has(t.id)).sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
    }
  }

  const search = all && all.length > 0 && (
    <form className="mt-6 flex gap-2" action="/trips">
      <input
        name="q"
        defaultValue={q}
        maxLength={200}
        aria-label="Search your trips"
        placeholder="Search your trips by meaning, e.g. 'temples', 'street food', 'beach'"
        className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm"
      />
      <button type="submit" className={buttonVariants({ size: "sm", variant: "outline" })}>
        Search
      </button>
      {q && (
        <Link href="/trips" className={buttonVariants({ size: "sm", variant: "ghost" })}>
          Clear
        </Link>
      )}
    </form>
  );

  if (q && all?.length && !trips?.length) {
    return (
      <>
        {search}
        <p className="mt-6 rounded-xl border p-6 text-sm text-muted-foreground" data-testid="no-search-results">
          No trips match &ldquo;{q}&rdquo;.
        </p>
      </>
    );
  }

  if (!trips?.length) {
    return (
      <p className="mt-8 rounded-xl border p-6 text-sm text-muted-foreground">
        No saved trips yet. Plan one, then press <strong>Save trip</strong>.
      </p>
    );
  }
  return (
    <>
      {search}
      {searchNote && <p className="mt-2 text-xs text-muted-foreground">{searchNote}</p>}
      <ul className="mt-6 divide-y rounded-xl border" data-testid="trip-list">
        {trips.map((t) => {
          const days = (t.trip_days as unknown as { count: number }[])[0]?.count ?? 0;
          const people = (t.trip_members as unknown as { count: number }[])[0]?.count ?? 1;
          const shared = t.owner_id !== user.id;
          return (
            <li key={t.id}>
              <Link
                href={`/trips/${t.id}`}
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-muted"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{t.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {t.destination} · {days} {days === 1 ? "day" : "days"}
                    {people > 1 && ` · ${people} travellers`}
                    {shared && (
                      <span className="ml-1 rounded bg-primary/10 px-1.5 py-0.5 text-primary">shared with you</span>
                    )}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {new Date(t.created_at).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" })}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 text-sm text-muted-foreground">
        The planner learns your travel style from these trips.{" "}
        <Link href="/style" className="underline underline-offset-2">
          See what it knows
        </Link>
      </p>
    </>
  );
}

function TripListSkeleton() {
  return (
    <div className="mt-6 space-y-2">
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  );
}
