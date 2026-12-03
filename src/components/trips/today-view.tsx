"use client";

import {
  CheckCircle2,
  Circle,
  Clock,
  CloudDownload,
  CloudRain,
  Loader2,
  LocateFixed,
  Navigation,
  Route,
  Timer,
  Utensils,
  WifiOff,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { MAP_STYLES, stopKey } from "@/components/map/trip-map";
import { Button } from "@/components/ui/button";
import { googleMapsDayUrl } from "@/lib/export/export";
import { distanceKm, type LngLat } from "@/lib/geo/distance";
import type { Itinerary, Place } from "@/lib/itinerary/schema";
import type { NearbyKind, NearbyPlace } from "@/lib/live/nearby";
import {
  type DayChange,
  insertStop,
  isOutdoor,
  liveStatus,
  runningLate,
  toMin,
  toTime,
  tripDayFor,
} from "@/lib/live/today";
import { offlineReady, saveForOffline } from "@/lib/offline/save";
import { cn } from "@/lib/utils";

type Props = {
  tripId: string;
  itinerary: Itinerary;
  /** net votes per stop name (👍 − 👎), used to decide what to drop when running late */
  scoreByName: Map<string, number>;
  /** someone in the group has a vegetarian/vegan dealbreaker */
  vegetarian: boolean;
  isOwner: boolean;
  onFocusStop: (key: string) => void;
  /** save a changed plan (applied straight away for the owner, a suggestion for everyone else) */
  onChangePlan: (it: Itinerary, note: string) => Promise<void>;
};

/** The traveller's clock. `?now=2027-05-17T11:40` overrides it (demos and tests). */
function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const override = new URLSearchParams(window.location.search).get("now");
    if (override && !Number.isNaN(Date.parse(override))) {
      setNow(new Date(override));
      return;
    }
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const inMinutes = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);

type Pending = { change: DayChange; note: string };

/**
 * Phase 5 trip mode: today's day, what's on now and next, directions from where you are, and one-tap
 * fixes for real life: running late, rain, hunger. All timing is done by code (lib/live/today.ts);
 * nearby places are real and open now (OpenStreetMap, /api/nearby).
 */
export function TodayView({ tripId, itinerary, scoreByName, vegetarian, isOwner, onFocusStop, onChangePlan }: Props) {
  const clock = useClock();
  const today = clock ? localDate(clock) : null;
  const nowMin = clock ? toMin(localTime(clock)) : 0;
  const tripDay = today ? tripDayFor(itinerary, today) : null;
  const [picked, setPicked] = useState<number | null>(null);
  const dayNum = picked ?? tripDay ?? itinerary.days[0]?.day ?? 1;
  const day = itinerary.days.find((d) => d.day === dayNum) ?? itinerary.days[0];
  const previewing = tripDay === null || dayNum !== tripDay;

  // Stops marked done, remembered on this device per trip + day.
  const doneKey = `tc:done:${tripId}:${dayNum}`;
  const [done, setDone] = useState<Set<number>>(new Set());
  useEffect(() => {
    try {
      setDone(new Set(JSON.parse(localStorage.getItem(doneKey) ?? "[]")));
    } catch {
      setDone(new Set());
    }
  }, [doneKey]);
  function toggleDone(i: number) {
    const next = new Set(done);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setDone(next);
    localStorage.setItem(doneKey, JSON.stringify([...next]));
  }

  // Where am I? (only when asked; the browser asks for permission)
  const [me, setMe] = useState<LngLat | null>(null);
  const [locating, setLocating] = useState(false);
  const locate = useCallback(() => {
    if (!navigator.geolocation) return void toast.error("This browser can't share your location.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setMe([p.coords.longitude, p.coords.latitude]);
        setLocating(false);
      },
      () => {
        setLocating(false);
        toast.error("Couldn't get your location. Check the browser's location permission.");
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }, []);

  const status = useMemo(() => liveStatus(day, nowMin, done), [day, nowMin, done]);
  const next = status.next !== null ? day.places[status.next] : null;
  const current = status.current !== null ? day.places[status.current] : null;
  const toNextKm = me && next?.coords ? distanceKm(me, next.coords) : null;

  const [pending, setPending] = useState<Pending | null>(null);
  const [saving, setSaving] = useState(false);
  const [nearby, setNearby] = useState<{
    kind: NearbyKind;
    title: string;
    places: NearbyPlace[] | null;
    replace: number | null;
  } | null>(null);

  function proposeLate() {
    if (status.next === null) return void toast("Nothing left today. Enjoy the evening!");
    // Late for the stop you should be at now (or the next one): it and everything after move back.
    const from = status.current ?? status.next;
    const change = runningLate(day, nowMin, from, { score: scoreByName });
    if (!change.moved.length && !change.dropped.length) return void toast("You're on time. Nothing needs to move.");
    setNearby(null);
    setPending({ change, note: `Running late (day ${dayNum})` });
  }

  async function openNearby(kind: NearbyKind, replace: number | null) {
    const target = replace !== null ? day.places[replace] : null;
    const center =
      (kind === "food" ? me : null) ?? target?.coords ?? current?.coords ?? next?.coords ?? itinerary.center;
    if (!center || !clock) return void toast.error("No location to search near. Tap 'Where am I?' first.");
    const at = target ? target.time : localTime(clock);
    setPending(null);
    setNearby({
      kind,
      replace,
      places: null,
      title:
        kind === "food"
          ? `Open now near ${me ? "you" : ((current ?? next)?.name ?? "you")}`
          : `Indoor instead of ${target?.name ?? "your next stop"}`,
    });
    const res = await fetch("/api/nearby", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        center,
        date: today,
        time: at,
        countryCode: itinerary.countryCode,
        vegetarian: kind === "food" && vegetarian,
      }),
    }).catch(() => null);
    const json = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) {
      setNearby(null);
      return void toast.error(json.error ?? "Couldn't search nearby. Are you offline?");
    }
    setNearby((n) => (n ? { ...n, places: json.places ?? [] } : n));
  }

  function pickNearby(p: NearbyPlace) {
    if (!nearby) return;
    const base: Omit<Place, "time"> = {
      name: p.name,
      category:
        nearby.kind === "food" ? "food" : p.type === "mall" || p.type === "department_store" ? "shopping" : "culture",
      durationMinutes: nearby.kind === "food" ? 60 : (day.places[nearby.replace ?? -1]?.durationMinutes ?? 90),
      estCost: 0,
      note: [p.cuisine, p.hoursText ? `hours ${p.hoursText}` : "hours unknown", "added in trip mode"]
        .filter(Boolean)
        .join(" · "),
      approxLat: p.coords[1],
      approxLng: p.coords[0],
      coords: p.coords,
      coordsSource: "osm",
      osmId: p.osmId,
    };
    const change =
      nearby.replace !== null
        ? insertStop(day, base, toMin(day.places[nearby.replace].time), nearby.replace, { replace: true })
        : insertStop(day, base, nowMin + p.walkMinutes, status.current !== null ? status.current + 1 : status.next);
    setNearby(null);
    setPending({
      change,
      note: nearby.kind === "food" ? `Hungry now: ${p.name} (day ${dayNum})` : `Rain swap: ${p.name} (day ${dayNum})`,
    });
  }

  async function applyPending() {
    if (!pending) return;
    setSaving(true);
    try {
      const days = itinerary.days.map((d) => (d.day === dayNum ? { ...d, places: pending.change.places } : d));
      const places = days.flatMap((d) => d.places);
      await onChangePlan(
        {
          ...itinerary,
          days,
          stats: {
            ...itinerary.stats,
            places: places.length,
            located: places.filter((p) => p.coordsSource === "osm").length,
            approximate: places.filter((p) => p.coordsSource === "ai").length,
            estTotal: places.reduce((s, p) => s + p.estCost, 0),
          },
        },
        pending.note,
      );
      // Stop indexes shift when stops are added/removed; start the done list again for this day.
      setDone(new Set());
      localStorage.removeItem(doneKey);
      setPending(null);
    } finally {
      setSaving(false);
    }
  }

  if (!clock) return null;
  const outdoorAhead = day.places
    .map((p, i) => ({ p, i }))
    .filter(({ p, i }) => isOutdoor(p) && !done.has(i) && toMin(p.time) + p.durationMinutes > nowMin);
  const routeUrl = googleMapsDayUrl(
    { places: day.places.filter((_, i) => !done.has(i) && i >= (status.current ?? status.next ?? 0)) },
    itinerary.destination,
    { from: me },
  );

  return (
    <div className="space-y-4 text-sm" data-testid="today-view">
      <section>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-medium">
            Day {dayNum}: {day.title}
          </h3>
          <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
            <Clock className="size-3" /> {localTime(clock)}
          </span>
        </div>
        {previewing && (
          <p className="mt-1 rounded-md bg-muted/60 p-2 text-xs" data-testid="today-preview-note">
            {tripDay === null
              ? itinerary.startDate
                ? "Your trip isn't on today's date, so this is a preview of how trip mode works on the day."
                : "Add dates to the trip to use trip mode on the day. Here's a preview."
              : `Previewing day ${dayNum}. Today is day ${tripDay}.`}
          </p>
        )}
        {itinerary.days.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {itinerary.days.map((d) => (
              <button
                key={d.day}
                type="button"
                aria-pressed={d.day === dayNum}
                onClick={() => setPicked(d.day)}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-xs",
                  d.day === dayNum ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
                )}
              >
                Day {d.day}
                {d.day === tripDay ? " · today" : ""}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-lg border p-3" data-testid="next-stop">
        {status.finished ? (
          <p>All done for today. 🎉</p>
        ) : (
          <>
            {current && (
              <p className="mb-2 text-xs text-muted-foreground">
                Now: <strong className="text-foreground">{current.name}</strong> until{" "}
                {toTime(toMin(current.time) + current.durationMinutes)}
              </p>
            )}
            {next && (
              <>
                <p className="text-xs text-muted-foreground">Next</p>
                <button
                  type="button"
                  className="text-left text-base font-semibold hover:underline"
                  onClick={() => status.next !== null && onFocusStop(stopKey(dayNum, status.next))}
                >
                  {next.time} · {next.name}
                </button>
                <p className={cn("text-xs", status.lateBy > 0 ? "text-amber-600" : "text-muted-foreground")}>
                  {status.lateBy > 0
                    ? `You're ${inMinutes(status.lateBy)} behind`
                    : status.startsIn !== null
                      ? `Starts in ${inMinutes(Math.max(0, status.startsIn))}`
                      : ""}
                  {toNextKm !== null &&
                    ` · ${toNextKm.toFixed(1)} km away (≈${Math.round(((toNextKm * 1.3) / 4.8) * 60)} min walk)`}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {next.coords && (
                    <a
                      className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground"
                      href={googleMapsDayUrl({ places: [next] }, itinerary.destination, { from: me }) ?? "#"}
                      target="_blank"
                      rel="noopener"
                    >
                      <Navigation className="size-3.5" /> Directions
                    </a>
                  )}
                  {!me && (
                    <Button size="sm" variant="outline" onClick={locate} disabled={locating}>
                      {locating ? <Loader2 className="animate-spin" /> : <LocateFixed />} Where am I?
                    </Button>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </section>

      <section aria-label="Something changed?">
        <p className="mb-1.5 text-xs font-medium">Something changed?</p>
        <div className="grid grid-cols-3 gap-1.5">
          <Button
            variant="outline"
            className="h-auto flex-col gap-1 py-2 text-xs"
            onClick={proposeLate}
            data-testid="running-late"
          >
            <Timer /> Running late
          </Button>
          <Button
            variant="outline"
            className="h-auto flex-col gap-1 py-2 text-xs"
            onClick={() =>
              outdoorAhead.length
                ? openNearby("indoor", outdoorAhead[0].i)
                : toast("No outdoor stops left today, so rain won't spoil anything.")
            }
            data-testid="raining"
          >
            <CloudRain /> It's raining
          </Button>
          <Button
            variant="outline"
            className="h-auto flex-col gap-1 py-2 text-xs"
            onClick={() => openNearby("food", null)}
            data-testid="hungry"
          >
            <Utensils /> Hungry now
          </Button>
        </div>
      </section>

      {nearby && (
        <section className="rounded-lg border p-3" data-testid="nearby">
          <div className="mb-2 flex items-center justify-between">
            <p className="font-medium">{nearby.title}</p>
            <Button size="icon-sm" variant="ghost" aria-label="Close" onClick={() => setNearby(null)}>
              <X />
            </Button>
          </div>
          {nearby.places === null ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Checking OpenStreetMap for places open now…
            </p>
          ) : nearby.places.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nothing open found within about 1 km.</p>
          ) : (
            <ul className="space-y-1.5">
              {nearby.places.map((p) => (
                <li
                  key={p.osmId ?? p.name}
                  className="flex items-start justify-between gap-2 rounded-md p-1.5 hover:bg-muted"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {p.name}
                      {p.vegetarian && <span title="vegetarian options"> 🌱</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[p.cuisine ?? p.type.replace(/_/g, " "), `${p.walkMinutes} min walk`].join(" · ")}
                      {" · "}
                      <span
                        className={
                          p.hours === "open" ? "text-emerald-600" : p.hours === "closes-during" ? "text-amber-600" : ""
                        }
                      >
                        {p.hours === "open"
                          ? `open (${p.hoursText})`
                          : p.hours === "closes-during"
                            ? `closes soon (${p.hoursText})`
                            : "hours unknown"}
                      </span>
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => pickNearby(p)}>
                    {nearby.replace !== null ? "Swap" : "Add"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            From OpenStreetMap. Prices aren't known; hours may be missing or out of date.
          </p>
        </section>
      )}

      {pending && (
        <section className="rounded-lg border border-primary/40 bg-primary/5 p-3" data-testid="pending-change">
          <p className="mb-1 font-medium">New plan for the rest of the day</p>
          <ul className="space-y-0.5 text-xs">
            {pending.change.added.map((n) => (
              <li key={`a-${n}`}>➕ {n}</li>
            ))}
            {pending.change.moved.map((m) => (
              <li key={`m-${m.name}`}>
                🕒 {m.name}: {m.from} → {m.to}
              </li>
            ))}
            {pending.change.dropped.map((n) => (
              <li key={`d-${n}`}>➖ {n}</li>
            ))}
          </ul>
          <div className="mt-2 flex gap-1.5">
            <Button size="sm" onClick={applyPending} disabled={saving} data-testid="apply-change">
              {saving && <Loader2 className="animate-spin" />}
              {isOwner ? "Update the plan" : "Suggest to the owner"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPending(null)}>
              Cancel
            </Button>
          </div>
        </section>
      )}

      <OfflineSection itinerary={itinerary} tripId={tripId} />

      <section>
        <div className="mb-1.5 flex items-center justify-between">
          <p className="text-xs font-medium">Today's stops</p>
          {routeUrl && (
            <a
              className="flex items-center gap-1 text-xs text-primary hover:underline"
              href={routeUrl}
              target="_blank"
              rel="noopener"
            >
              <Route className="size-3" /> Rest of day in Google Maps
            </a>
          )}
        </div>
        <ul className="space-y-1">
          {day.places.map((p, i) => (
            <li
              key={`${p.name}-${p.time}`}
              className={cn("flex items-center gap-2 text-xs", done.has(i) && "text-muted-foreground line-through")}
            >
              <button
                type="button"
                aria-label={done.has(i) ? `Mark ${p.name} not done` : `Mark ${p.name} done`}
                aria-pressed={done.has(i)}
                onClick={() => toggleDone(i)}
                className="text-muted-foreground hover:text-primary"
              >
                {done.has(i) ? <CheckCircle2 className="size-4 text-emerald-600" /> : <Circle className="size-4" />}
              </button>
              <span className="tabular-nums">{p.time}</span>
              <span
                className={cn("truncate", i === status.current && "font-semibold", i === status.next && "font-medium")}
              >
                {p.name}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** "Save for offline" + an "you're offline" notice. */
function OfflineSection({ itinerary, tripId }: { itinerary: Itinerary; tripId: string }) {
  const { resolvedTheme } = useTheme();
  const [online, setOnline] = useState(true);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const key = `tc:offline:${tripId}`;

  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    offlineReady().then(setReady);
    setSavedAt(localStorage.getItem(key));
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, [key]);

  async function save() {
    setProgress({ done: 0, total: 0 });
    try {
      const style = resolvedTheme === "dark" ? MAP_STYLES.dark : MAP_STYLES.light;
      const r = await saveForOffline(itinerary, style, (done, total) => setProgress({ done, total }));
      const when = new Date().toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
      localStorage.setItem(key, when);
      setSavedAt(when);
      toast.success(`Saved for offline: this trip and ${r.saved} map tiles around your stops.`);
    } catch {
      toast.error("Couldn't save for offline. Try again with a better connection.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <section className="rounded-lg bg-muted/50 p-3 text-xs" data-testid="offline">
      {!online && (
        <p className="mb-2 flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
          <WifiOff className="size-3.5" /> You're offline. Showing your saved plan; changes need a connection.
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground">
          {savedAt
            ? `Saved for offline (${savedAt}).`
            : "No signal abroad? Save this trip and the map around your stops."}
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={save}
          disabled={!online || !ready || progress !== null}
          data-testid="save-offline"
        >
          {progress ? <Loader2 className="animate-spin" /> : <CloudDownload />}
          {progress
            ? progress.total
              ? `${Math.round((progress.done / progress.total) * 100)}%`
              : "…"
            : savedAt
              ? "Update"
              : "Save"}
        </Button>
      </div>
      {!ready && online && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          Offline saving turns on after the app has loaded once (live site only).
        </p>
      )}
    </section>
  );
}
