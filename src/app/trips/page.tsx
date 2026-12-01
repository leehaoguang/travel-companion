import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My trips" };

export default function TripsPage() {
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
          <TripList />
        </Suspense>
      </main>
    </>
  );
}

async function TripList() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const supabase = await createClient();
  const { data: trips } = await supabase
    .from("trips")
    .select("id, title, destination, created_at, owner_id, trip_days(count), trip_members(count)")
    .order("created_at", { ascending: false });

  if (!trips?.length) {
    return (
      <p className="mt-8 rounded-xl border p-6 text-sm text-muted-foreground">
        No saved trips yet. Plan one, then press <strong>Save trip</strong>.
      </p>
    );
  }
  return (
    <ul className="mt-6 divide-y rounded-xl border">
      {trips.map((t) => {
        const days = (t.trip_days as unknown as { count: number }[])[0]?.count ?? 0;
        const people = (t.trip_members as unknown as { count: number }[])[0]?.count ?? 1;
        const shared = t.owner_id !== user.id;
        return (
          <li key={t.id}>
            <Link href={`/trips/${t.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-muted">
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
