"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { deleteTrip } from "@/app/trips/actions";
import { ItineraryPanel } from "@/components/itinerary/itinerary-panel";
import { TripMap } from "@/components/map/trip-map";
import { Button } from "@/components/ui/button";
import type { Itinerary } from "@/lib/itinerary/schema";

/** A saved trip: the same map + day list as the planner, read-only, with delete. */
export function TripView({ id, itinerary }: { id: string; itinerary: Itinerary }) {
  const [activeDay, setActiveDay] = useState<number | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const [wide, setWide] = useState(true);
  const [deleting, startDelete] = useTransition();

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    setWide(mq.matches);
    setOpen(mq.matches);
  }, []);

  return (
    <div className="relative min-h-0 flex-1">
      <TripMap
        itinerary={itinerary}
        activeDay={activeDay}
        focus={focus}
        onSelectStop={setFocus}
        padLeft={open && wide ? 360 : 0}
        padTop={!wide ? 70 : 0}
      />
      <ItineraryPanel
        itinerary={itinerary}
        activeDay={activeDay}
        onActiveDay={(d) => {
          setActiveDay(d);
          setFocus(null);
        }}
        focus={focus}
        onFocus={(k) => {
          setFocus(k);
          if (!wide) setOpen(false);
        }}
        open={open}
        onOpenChange={setOpen}
        actions={
          <Button
            size="sm"
            variant="ghost"
            disabled={deleting}
            onClick={() => {
              if (confirm(`Delete "${itinerary.title}"? This can't be undone.`)) startDelete(() => deleteTrip(id));
            }}
          >
            <Trash2 /> Delete
          </Button>
        }
      />
    </div>
  );
}
