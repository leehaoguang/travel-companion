"use client";

import {
  Bed,
  Bus,
  ChevronDown,
  ChevronUp,
  Landmark,
  Leaf,
  type LucideIcon,
  MapPin,
  Moon,
  Palette,
  ShoppingBag,
  Sparkles,
  Ticket,
  Users,
  Utensils,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { DayHealth, HealthSummary, StopHealth, TravelLine } from "@/components/itinerary/health";
import { stopKey } from "@/components/map/trip-map";
import { dayColor, type Itinerary, type Place } from "@/lib/itinerary/schema";
import type { HealthReport } from "@/lib/reality/schema";
import { cn } from "@/lib/utils";
import { ExportMenu } from "./export-menu";

const ICONS: Record<string, LucideIcon> = {
  food: Utensils,
  sight: Landmark,
  nature: Leaf,
  culture: Palette,
  shopping: ShoppingBag,
  nightlife: Moon,
  activity: Ticket,
  relax: Sparkles,
  transport: Bus,
  stay: Bed,
};

export function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${Math.round(amount)} ${currency}`;
  }
}

type Props = {
  itinerary: Itinerary;
  activeDay: number | null;
  onActiveDay: (day: number | null) => void;
  focus: string | null;
  onFocus: (key: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** buttons such as Save / Delete */
  actions?: ReactNode;
  /** extra views next to the plan, e.g. Money and People on a shared trip */
  views?: { id: string; label: string; content: ReactNode }[];
  /** something to show on the right of each stop, e.g. vote buttons */
  renderStopExtra?: (place: Place, day: number, index: number) => ReactNode;
  /** small content under the title, e.g. who's online */
  headerExtra?: ReactNode;
  /** trip health check (opening hours, travel times, weather, holidays) */
  health?: HealthReport | null;
  checking?: boolean;
  /** "Fix this day": ask the AI to re-plan one day using the health check */
  onFixDay?: (day: number) => void;
  /** a notice above everything else, e.g. "Previewing a suggested plan" */
  banner?: ReactNode;
  /** control which view is shown ("plan" or a view id); uncontrolled if omitted */
  view?: string;
  onViewChange?: (view: string) => void;
};

export function ItineraryPanel({
  itinerary,
  activeDay,
  onActiveDay,
  focus,
  onFocus,
  open,
  onOpenChange,
  actions,
  views,
  renderStopExtra,
  headerExtra,
  health,
  checking,
  onFixDay,
  banner,
  view: viewProp,
  onViewChange,
}: Props) {
  const [viewState, setViewState] = useState("plan");
  const view = viewProp ?? viewState;
  const setView = onViewChange ?? setViewState;
  const current = views?.find((v) => v.id === view);
  const days = itinerary.days.filter((d) => activeDay === null || d.day === activeDay);
  const overBudget = itinerary.budgetTotal !== null && itinerary.stats.estTotal > itinerary.budgetTotal;

  return (
    <section
      aria-label="Itinerary"
      data-testid="itinerary-panel"
      className={cn(
        "absolute z-10 flex flex-col overflow-hidden rounded-xl border bg-background/95 shadow-lg backdrop-blur",
        open
          ? "inset-2 md:inset-auto md:top-3 md:bottom-3 md:left-3 md:w-[22rem]"
          : "top-2 left-2 max-w-[calc(100%-4rem)] md:top-3 md:left-3",
      )}
    >
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        className="flex items-start gap-2 px-4 py-3 text-left hover:bg-muted/50"
      >
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{itinerary.title}</h2>
          <p className="truncate text-xs text-muted-foreground">
            {itinerary.destination} · {itinerary.days.length} {itinerary.days.length === 1 ? "day" : "days"} · ≈
            {formatMoney(itinerary.stats.estTotal, itinerary.currency)} pp
          </p>
        </div>
        {open ? <ChevronUp className="mt-1 size-4 shrink-0" /> : <ChevronDown className="mt-1 size-4 shrink-0" />}
      </button>
      {open && headerExtra && <div className="px-4 pb-2">{headerExtra}</div>}
      {open && banner}

      {open && views && (
        <div className="grid border-t p-1.5" style={{ gridTemplateColumns: `repeat(${views.length + 1}, 1fr)` }}>
          {[{ id: "plan", label: "Plan" }, ...views].map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setView(v.id)}
              aria-pressed={view === v.id}
              className={cn(
                "rounded-md py-1.5 text-xs font-medium",
                view === v.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}

      {open && current && <div className="min-h-0 flex-1 overflow-y-auto border-t px-3 py-3">{current.content}</div>}

      {open && !current && (
        <>
          <div className="flex gap-1.5 overflow-x-auto border-y px-3 py-2" role="tablist" aria-label="Days">
            <DayTab active={activeDay === null} onClick={() => onActiveDay(null)}>
              All
            </DayTab>
            {itinerary.days.map((d) => (
              <DayTab
                key={d.day}
                active={activeDay === d.day}
                color={dayColor(d.day)}
                onClick={() => onActiveDay(d.day)}
              >
                Day {d.day}
              </DayTab>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            <HealthSummary report={health ?? null} checking={!!checking} />
            {itinerary.groupNote && activeDay === null && (
              <p className="mb-3 rounded-lg bg-muted/60 p-2.5 text-xs" data-testid="group-note">
                <Users className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
                {itinerary.groupNote}
              </p>
            )}
            {days.map((d) => (
              <div key={d.day} className="mb-4 last:mb-0">
                <h3 className="mb-1 flex items-center gap-2 text-sm font-medium">
                  <span className="size-2.5 rounded-full" style={{ background: dayColor(d.day) }} aria-hidden />
                  Day {d.day}: {d.title}
                </h3>
                <DayHealth
                  check={health?.days.find((x) => x.day === d.day)}
                  onFix={onFixDay ? () => onFixDay(d.day) : undefined}
                />
                <ol className="space-y-1">
                  {d.places.map((p, i) => {
                    const key = stopKey(d.day, i);
                    const Icon = ICONS[p.category] ?? MapPin;
                    return (
                      <li key={key}>
                        <TravelLine stop={health?.days.find((x) => x.day === d.day)?.stops[i]} />
                        <div className="flex items-start gap-1">
                          <button
                            type="button"
                            onClick={() => onFocus(key)}
                            disabled={!p.coords}
                            className={cn(
                              "flex min-w-0 flex-1 gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent",
                              focus === key && "bg-muted",
                            )}
                          >
                            <span
                              className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                              style={{ background: dayColor(d.day) }}
                            >
                              {i + 1}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline justify-between gap-2">
                                <span className="font-medium">{p.name}</span>
                                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{p.time}</span>
                              </span>
                              <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Icon className="size-3" aria-hidden />
                                {p.category} · {Math.round(p.durationMinutes / 15) / 4}h ·{" "}
                                {p.estCost > 0 ? formatMoney(p.estCost, itinerary.currency) : "free"}
                                {p.coordsSource === "ai" && (
                                  <em className="not-italic text-amber-600"> · approx. location</em>
                                )}
                                {!p.coords && <em className="not-italic text-amber-600"> · not on map</em>}
                              </span>
                              {p.note && <span className="mt-1 block text-xs">{p.note}</span>}
                              {(p.optional || (p.forWhom && p.forWhom.length > 0)) && (
                                <span className="mt-1 flex flex-wrap gap-1 text-[11px]" data-testid="stop-for">
                                  {p.optional && (
                                    <span className="rounded-full border border-dashed px-1.5 text-muted-foreground">
                                      optional extra
                                    </span>
                                  )}
                                  {p.forWhom?.map((n) => (
                                    <span key={n} className="rounded-full bg-primary/10 px-1.5 text-primary">
                                      for {n}
                                    </span>
                                  ))}
                                </span>
                              )}
                              <StopHealth stop={health?.days.find((x) => x.day === d.day)?.stops[i]} />
                            </span>
                          </button>
                          {renderStopExtra?.(p, d.day, i)}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}

            {itinerary.tips.length > 0 && activeDay === null && (
              <div className="mt-4 rounded-lg bg-muted/60 p-3 text-xs">
                <p className="mb-1 font-medium">Tips</p>
                <ul className="list-disc space-y-1 pl-4">
                  {itinerary.tips.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <footer className="flex items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
            <span className={cn(overBudget && "text-amber-600")}>
              ≈{formatMoney(itinerary.stats.estTotal, itinerary.currency)}
              {itinerary.budgetTotal !== null && ` of ${formatMoney(itinerary.budgetTotal, itinerary.currency)} budget`}
            </span>
            <span className="flex gap-1">
              <ExportMenu itinerary={itinerary} />
              {actions}
            </span>
          </footer>
        </>
      )}
    </section>
  );
}

function DayTab({
  active,
  color,
  onClick,
  children,
}: {
  active: boolean;
  color?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full border px-3 py-1 text-xs font-medium",
        active ? "border-transparent text-white" : "hover:bg-muted",
      )}
      style={active ? { background: color ?? "var(--primary)" } : undefined}
    >
      {children}
    </button>
  );
}
