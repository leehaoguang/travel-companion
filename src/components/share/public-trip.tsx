import { Copy, MapPin } from "lucide-react";
import { copyTrip } from "@/app/share/actions";
import { JournalBody } from "@/components/trips/journal-body";
import { Button } from "@/components/ui/button";
import { dayColor } from "@/lib/itinerary/schema";
import { formatMoney } from "@/lib/money/format";
import type { PublicTrip } from "@/lib/share/public";
import { tripJsonLd } from "@/lib/share/public";
import { PublicMap } from "./public-map";

/**
 * Phase 6 · a public, read-only trip page. Rendered on the server as plain HTML (good for search engines
 * and link previews); only the map runs in the browser.
 */
export function PublicTripView({ trip, preview = false }: { trip: PublicTrip; preview?: boolean }) {
  const it = trip.itinerary;
  const stops = it.days.reduce((s, d) => s + d.places.length, 0);
  const copy = copyTrip.bind(null, trip.slug);
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6" data-testid="public-trip">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD must be inline; content is escaped below
        dangerouslySetInnerHTML={{ __html: JSON.stringify(tripJsonLd(trip)).replace(/</g, "\\u003c") }}
      />
      <p className="flex items-center gap-1 text-sm text-muted-foreground">
        <MapPin className="size-4" aria-hidden /> {it.destination}
      </p>
      <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">{it.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {it.days.length} {it.days.length === 1 ? "day" : "days"} · {stops} stops · about{" "}
        {formatMoney(it.stats.estTotal, it.currency)} per person in activities
        {trip.copies > 0 && ` · copied by ${trip.copies} ${trip.copies === 1 ? "traveller" : "travellers"}`}
      </p>
      <form action={copy} className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={preview} data-testid="copy-trip">
          <Copy /> Copy this trip
        </Button>
        <span className="text-xs text-muted-foreground">
          It becomes your own trip to change, date and share with friends (free; sign-in needed).
        </span>
      </form>

      <div className="mt-6">
        <PublicMap itinerary={it} />
      </div>

      <div className="mt-8 grid gap-8 md:grid-cols-[1fr_minmax(0,22rem)]">
        <section aria-label="Itinerary" className="flex flex-col gap-6">
          {it.days.map((d) => (
            <div key={d.day}>
              <h2 className="flex items-center gap-2 font-semibold">
                <span className="size-2.5 rounded-full" style={{ background: dayColor(d.day) }} />
                Day {d.day} · {d.title}
              </h2>
              <ol className="mt-2 flex flex-col gap-2">
                {d.places.map((p) => (
                  <li key={`${p.name}-${p.time}`} className="rounded-lg border p-3 text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium">
                        <span className="mr-2 tabular-nums text-muted-foreground">{p.time}</span>
                        {p.name}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {p.estCost ? formatMoney(p.estCost, it.currency) : "Free"}
                      </span>
                    </div>
                    {p.note && <p className="mt-1 text-muted-foreground">{p.note}</p>}
                  </li>
                ))}
              </ol>
            </div>
          ))}
          {it.tips.length > 0 && (
            <div className="rounded-lg border p-3 text-sm">
              <h2 className="font-medium">Tips</h2>
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                {it.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
        {trip.journal ? (
          <aside className="flex flex-col gap-3 text-sm" aria-label="Travel journal" data-testid="public-journal">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">From the travel journal</p>
            <JournalBody journal={trip.journal} />
          </aside>
        ) : null}
      </div>
      <p className="mt-10 text-xs text-muted-foreground">
        Shared on{" "}
        {new Date(trip.publishedAt).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" })} with
        Travel Companion. Prices and opening hours are estimates; check before you go.
      </p>
    </main>
  );
}
