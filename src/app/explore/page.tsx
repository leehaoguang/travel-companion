import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listPublicTrips } from "@/lib/share/public";

export const metadata: Metadata = {
  title: "Explore trips",
  description: "Real trip plans shared by travellers. Open one, then copy it and make it yours.",
};

export default function ExplorePage({ searchParams }: PageProps<"/explore">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <h1 className="text-2xl font-semibold">Explore trips</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Plans shared by travellers. Open one, then copy it and make it yours.
        </p>
        <Suspense fallback={<Skeleton className="mt-6 h-40 w-full" />}>
          <List searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function List({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = String((await searchParams).q ?? "")
    .trim()
    .slice(0, 80);
  const trips = await listPublicTrips(48, q);
  return (
    <>
      <form className="mt-6 flex gap-2" action="/explore">
        <input
          name="q"
          defaultValue={q}
          aria-label="Search by place"
          placeholder="Search by place, e.g. Kyoto"
          className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm"
        />
        <button type="submit" className={buttonVariants({ size: "sm", variant: "outline" })}>
          Search
        </button>
      </form>
      {trips.length === 0 ? (
        <p className="mt-6 rounded-xl border p-6 text-sm text-muted-foreground">
          {q ? `No shared trips for “${q}” yet.` : "No shared trips yet."} Plan one and share it from its Journal tab.
        </p>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2" data-testid="explore-list">
          {trips.map((t) => (
            <li key={t.slug}>
              <Link href={`/t/${t.slug}`} className="block rounded-xl border p-4 hover:bg-muted">
                <span className="block text-xs text-muted-foreground">{t.destination}</span>
                <span className="mt-0.5 block font-medium">{t.title}</span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {t.days} {t.days === 1 ? "day" : "days"}
                  {t.copies > 0 && ` · copied ${t.copies}×`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
