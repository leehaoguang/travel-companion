"use client";

import { useState } from "react";
import { TripMap } from "@/components/map/trip-map";
import type { Itinerary } from "@/lib/itinerary/schema";
import { dayColor } from "@/lib/itinerary/schema";
import { cn } from "@/lib/utils";

/** Phase 6 · the map on a public trip page, with day filter chips. */
export function PublicMap({ itinerary }: { itinerary: Itinerary }) {
  const [day, setDay] = useState<number | null>(null);
  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="h-72 sm:h-96">
        <TripMap itinerary={itinerary} activeDay={day} />
      </div>
      <div className="flex flex-wrap gap-1.5 border-t p-2 text-xs">
        <button
          type="button"
          onClick={() => setDay(null)}
          className={cn("rounded-full border px-2.5 py-1", day === null && "bg-primary text-primary-foreground")}
        >
          All days
        </button>
        {itinerary.days.map((d) => (
          <button
            key={d.day}
            type="button"
            onClick={() => setDay(d.day)}
            className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1", day === d.day && "bg-muted")}
          >
            <span className="size-2 rounded-full" style={{ background: dayColor(d.day) }} />
            Day {d.day}
          </button>
        ))}
      </div>
    </div>
  );
}
