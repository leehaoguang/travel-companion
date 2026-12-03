"use client";

import { Bookmark, Check, Loader2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { memoryStatus } from "@/app/style/actions";
import { saveTrip } from "@/app/trips/actions";
import { ChatPanel } from "@/components/chat/chat-panel";
import { ItineraryPanel } from "@/components/itinerary/itinerary-panel";
import { useHealthCheck } from "@/components/itinerary/use-health-check";
import { TripMap } from "@/components/map/trip-map";
import { Button, buttonVariants } from "@/components/ui/button";
import { hasSupabase } from "@/lib/env";
import { Itinerary } from "@/lib/itinerary/schema";
import { fixRequest } from "@/lib/reality/fix";
import { createClient } from "@/lib/supabase/client";

const DRAFT_KEY = "tc:draft-itinerary";

/** The /plan screen: chat on the left; map + day-by-day itinerary on the right. */
export function Planner() {
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [activeDay, setActiveDay] = useState<number | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [wide, setWide] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [memory, setMemory] = useState<{ count: number; enabled: boolean } | null>(null);
  const [saving, startSaving] = useTransition();
  const sendRef = useRef<((text: string) => void) | null>(null);
  const { report: health, checking } = useHealthCheck(itinerary);

  function fixDay(day: number) {
    const check = health?.days.find((d) => d.day === day);
    const places = itinerary?.days.find((d) => d.day === day)?.places ?? [];
    if (check && sendRef.current) sendRef.current(fixRequest(check, places));
  }

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    // Restore the last itinerary (e.g. after signing in to save it).
    try {
      const draft = sessionStorage.getItem(DRAFT_KEY);
      const parsed = draft ? Itinerary.safeParse(JSON.parse(draft)) : null;
      if (parsed?.success) setItinerary(parsed.data);
    } catch {
      // ignore broken drafts
    }
    if (hasSupabase) {
      createClient()
        .auth.getSession()
        .then(({ data }) => {
          setSignedIn(Boolean(data.session));
          if (data.session) memoryStatus().then(setMemory, () => {});
        });
    }
    return () => mq.removeEventListener("change", update);
  }, []);

  const show = useCallback(
    (it: Itinerary) => {
      setItinerary(it);
      setActiveDay(null);
      setFocus(null);
      setSavedId(null);
      setPanelOpen(wide);
      try {
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify(it));
      } catch {
        // storage full / disabled
      }
    },
    [wide],
  );

  function save() {
    if (!itinerary) return;
    startSaving(async () => {
      const res = await saveTrip(itinerary);
      if (res.ok) {
        setSavedId(res.id);
        toast.success("Trip saved", {
          action: { label: "View", onClick: () => window.location.assign(`/trips/${res.id}`) },
        });
      } else {
        toast.error(res.error);
      }
    });
  }

  const actions = !hasSupabase ? null : savedId ? (
    <Link href={`/trips/${savedId}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
      <Check /> Saved
    </Link>
  ) : signedIn ? (
    <Button size="sm" onClick={save} disabled={saving}>
      {saving ? <Loader2 className="animate-spin" /> : <Bookmark />} Save trip
    </Button>
  ) : (
    <Link href="/login" className={buttonVariants({ size: "sm", variant: "outline" })}>
      Sign in to save
    </Link>
  );

  return (
    <main className="grid min-h-0 flex-1 grid-rows-[1fr_45%] md:grid-cols-[minmax(340px,420px)_1fr] md:grid-rows-1">
      <section className="min-h-0 border-b md:border-r md:border-b-0" aria-label="Chat">
        <ChatPanel onItinerary={show} onShowItinerary={show} sendRef={sendRef} memory={memory} />
      </section>
      <section className="relative min-h-0" aria-label="Map">
        <TripMap
          itinerary={itinerary}
          activeDay={activeDay}
          focus={focus}
          onSelectStop={setFocus}
          padLeft={itinerary && panelOpen && wide ? 360 : 0}
          padTop={itinerary && !wide ? 70 : 0}
        />
        {itinerary && (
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
              if (!wide) setPanelOpen(false);
            }}
            open={panelOpen}
            onOpenChange={setPanelOpen}
            actions={actions}
            health={health}
            checking={checking}
            onFixDay={fixDay}
          />
        )}
      </section>
    </main>
  );
}
