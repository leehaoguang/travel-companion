"use client";

import {
  Bus,
  CircleAlert,
  CircleCheck,
  CloudRain,
  Footprints,
  Info,
  Loader2,
  Sun,
  TriangleAlert,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DayCheck, HealthReport, StopCheck } from "@/lib/reality/schema";
import { cn } from "@/lib/utils";

const fmt = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m} min`;
};

/** "Trip check: 3 of 4 days look good" at the top of the plan. */
export function HealthSummary({ report, checking }: { report: HealthReport | null; checking: boolean }) {
  if (checking) {
    return (
      <p
        className="mb-3 flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground"
        data-testid="health-summary"
      >
        <Loader2 className="size-3.5 animate-spin" /> Checking opening hours, travel times, holidays and weather…
      </p>
    );
  }
  if (!report) return null;
  const { days, okDays, errors, warnings, hoursKnown, stops } = report.summary;
  const allGood = okDays === days;
  return (
    <div
      data-testid="health-summary"
      className={cn(
        "mb-3 rounded-lg px-3 py-2 text-xs",
        allGood
          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          : "bg-amber-500/10 text-amber-800 dark:text-amber-300",
      )}
    >
      <p className="flex items-center gap-2 font-medium">
        {allGood ? <CircleCheck className="size-3.5" /> : <TriangleAlert className="size-3.5" />}
        Trip check: {okDays} of {days} {days === 1 ? "day looks" : "days look"} good
        {!allGood && ` · ${errors + warnings} ${errors + warnings === 1 ? "problem" : "problems"}`}
      </p>
      <p className="mt-0.5 text-muted-foreground">
        Opening hours known for {hoursKnown} of {stops} stops · travel times between every stop
      </p>
      {report.notes.map((n) => (
        <p key={n} className="mt-0.5 text-muted-foreground">
          {n}
        </p>
      ))}
    </div>
  );
}

/** Date, weather and problems under each day's title, plus "Fix this day". */
export function DayHealth({ check, onFix }: { check?: DayCheck; onFix?: () => void }) {
  if (!check) return <div className="mb-2" />;
  const problems = check.issues.filter((i) => i.level !== "info");
  const w = check.weather;
  return (
    <div className="mb-2 space-y-1.5 pl-4.5 text-xs" data-testid={`day-health-${check.day}`}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
        {check.date && (
          <span>
            {check.weekday?.slice(0, 3)}{" "}
            {new Date(`${check.date}T00:00:00Z`).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
              timeZone: "UTC",
            })}
          </span>
        )}
        {w && (
          <span
            className="inline-flex items-center gap-1"
            title={w.source === "typical" ? "Typical weather for these dates (past 3 years)" : "Forecast"}
          >
            {w.rainChance >= 50 ? <CloudRain className="size-3" /> : <Sun className="size-3" />}
            {w.tempMin}–{w.tempMax}°C · rain {w.rainChance}%{w.source === "typical" && " (typical)"}
          </span>
        )}
        {check.ok ? (
          <span className="inline-flex items-center gap-1 text-emerald-600">
            <CircleCheck className="size-3" /> looks good
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-amber-600">
            <TriangleAlert className="size-3" /> {problems.length} {problems.length === 1 ? "problem" : "problems"}
          </span>
        )}
      </p>
      {check.issues.length > 0 && (
        <ul className="space-y-1">
          {check.issues.map((i) => (
            <li
              key={`${i.kind}-${i.stopIndex}-${i.message}`}
              className={cn(
                "flex gap-1.5",
                i.level === "error"
                  ? "text-destructive"
                  : i.level === "warning"
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-muted-foreground",
              )}
            >
              {i.level === "info" ? (
                <Info className="mt-0.5 size-3 shrink-0" />
              ) : (
                <CircleAlert className="mt-0.5 size-3 shrink-0" />
              )}
              {i.message}
            </li>
          ))}
        </ul>
      )}
      {!check.ok && onFix && (
        <Button size="xs" variant="outline" onClick={onFix} data-testid={`fix-day-${check.day}`}>
          <Wand2 /> Fix this day
        </Button>
      )}
    </div>
  );
}

/** "🚶 12 min walk" between two stops; amber/red when you'd arrive late. */
export function TravelLine({ stop }: { stop?: StopCheck }) {
  if (!stop?.travel) return null;
  const t = stop.travel;
  const Icon = t.mode === "walk" ? Footprints : Bus;
  return (
    <p
      className={cn(
        "flex items-center gap-1.5 py-0.5 pl-11 text-[11px]",
        stop.lateBy > 60 ? "text-destructive" : stop.lateBy > 15 ? "text-amber-600" : "text-muted-foreground",
      )}
    >
      <Icon className="size-3" />
      {t.mode === "walk" ? `${fmt(t.minutes)} walk` : `~${fmt(t.minutes)} by taxi/transit`} · {t.km} km
      {stop.lateBy > 15 && ` · ~${fmt(stop.lateBy)} late`}
    </p>
  );
}

/** Opening-hours line inside a stop. */
export function StopHealth({ stop }: { stop?: StopCheck }) {
  if (!stop || stop.hours === "unknown") return null;
  const tone = {
    open: "text-emerald-600",
    closed: "text-destructive",
    "closes-during": "text-amber-600",
    "opens-late": "text-amber-600",
  }[stop.hours];
  const label = {
    open: "Open",
    closed: "Closed then",
    "closes-during": "Closes during your visit",
    "opens-late": "Not open yet when you arrive",
  }[stop.hours];
  return (
    <span className={cn("mt-1 block text-[11px]", tone)} data-testid="stop-hours">
      {label}
      {stop.hoursText && ` · ${stop.hoursText}`}
    </span>
  );
}
