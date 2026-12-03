"use client";

import { CalendarPlus, Map as MapIcon, Share2 } from "lucide-react";
import { toast } from "sonner";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { googleMapsDayUrl, icsFileName, toIcs } from "@/lib/export/export";
import type { Itinerary } from "@/lib/itinerary/schema";

/** Phase 5: "Export" → add the whole trip to your calendar, or open a day as a Google Maps route. */
export function ExportMenu({ itinerary, uid }: { itinerary: Itinerary; uid?: string }) {
  function downloadIcs() {
    const ics = toIcs(itinerary, { uidBase: uid ?? "trip" });
    if (!ics) return void toast('Add travel dates first (e.g. ask the AI for "12-15 May") so stops get real dates.');
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = icsFileName(itinerary.title);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Calendar file downloaded. Open it to add every stop to your calendar.");
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={buttonVariants({ size: "sm", variant: "ghost" })} data-testid="export">
        <Share2 /> Export
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60" align="end" side="top">
        <DropdownMenuItem onClick={downloadIcs} data-testid="export-ics">
          <CalendarPlus /> Add to calendar (.ics)
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Open in Google Maps</DropdownMenuLabel>
          {itinerary.days.map((d) => {
            const href = googleMapsDayUrl(d, itinerary.destination);
            return (
              <DropdownMenuItem
                key={d.day}
                disabled={!href}
                onClick={() => href && window.open(href, "_blank", "noopener")}
                data-testid={`export-maps-${d.day}`}
              >
                <MapIcon /> Day {d.day}: <span className="truncate">{d.title}</span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
