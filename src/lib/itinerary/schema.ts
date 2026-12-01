import { z } from "zod";

/**
 * The itinerary is the heart of Phase 1. The AI fills in `ItineraryInput` (via a tool call),
 * the server adds coordinates to produce `Itinerary`, and the UI / database use `Itinerary`.
 */

export const CATEGORIES = [
  "food",
  "sight",
  "nature",
  "culture",
  "shopping",
  "nightlife",
  "activity",
  "relax",
  "transport",
  "stay",
] as const;

export const PlaceInput = z.object({
  name: z
    .string()
    .min(2)
    .max(120)
    .describe("Exact name of a real, specific place as it appears on maps (e.g. 'Nishiki Market'), not a generic area"),
  category: z.enum(CATEGORIES),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .describe("Planned start time, 24h HH:MM"),
  durationMinutes: z.number().int().min(10).max(720),
  estCost: z.number().min(0).describe("Estimated cost per person in the trip currency; 0 if free"),
  note: z.string().max(240).describe("One short sentence: why go, or a practical tip"),
  approxLat: z.number().min(-90).max(90).describe("Your best estimate of the place's latitude"),
  approxLng: z.number().min(-180).max(180).describe("Your best estimate of the place's longitude"),
  forWhom: z
    .array(z.string().max(40))
    .max(8)
    .optional()
    .describe("Group trips only: names of the travellers this stop is mainly chosen for"),
  optional: z
    .boolean()
    .optional()
    .describe("Group trips only: true for a pricier extra that people can skip to stay within their budget"),
});

export const DayInput = z.object({
  day: z.number().int().min(1),
  title: z.string().max(80).describe("Short theme for the day, e.g. 'Temples & tea in Higashiyama'"),
  places: z.array(PlaceInput).min(1).max(8),
});

export const ItineraryInput = z.object({
  title: z.string().max(100),
  destination: z.string().max(120).describe("Main city/region and country, e.g. 'Kyoto, Japan'"),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .describe("ISO currency code used for all costs, e.g. JPY"),
  budgetTotal: z
    .number()
    .min(0)
    .nullable()
    .describe(
      "The user's total budget per person CONVERTED into `currency` (e.g. user says $1,500 for Tokyo → about 225000 JPY), or null if none given",
    ),
  startDate: z.iso
    .date()
    .nullable()
    .describe(
      "Date of Day 1 as YYYY-MM-DD if the user gave dates or a month (pick the next future occurrence when no year is given), else null",
    ),
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .describe("ISO 3166-1 alpha-2 code of the main country visited, e.g. TW, JP, FR"),
  days: z.array(DayInput).min(1).max(10),
  tips: z.array(z.string().max(200)).max(5).describe("A few practical tips for this trip"),
  groupNote: z
    .string()
    .max(400)
    .nullish()
    .describe("Group trips only: 1-2 sentences on how the plan balances everyone, naming people"),
});

export type ItineraryInput = z.infer<typeof ItineraryInput>;

const LngLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

export const Place = PlaceInput.extend({
  /** database id, present once the trip is saved (used for votes) */
  id: z.uuid().optional(),
  /** [lng, lat] to draw on the map, or null if we couldn't place it */
  coords: LngLat.nullable(),
  /** "osm" = verified on OpenStreetMap; "ai" = the AI's own estimate (shown as approximate) */
  coordsSource: z.enum(["osm", "ai"]).nullable(),
  osmId: z.string().nullable(),
});
export const Day = DayInput.extend({ places: z.array(Place) });

export const Itinerary = ItineraryInput.extend({
  days: z.array(Day),
  center: LngLat.nullable(),
  stats: z.object({
    places: z.number().int(),
    /** places verified on OpenStreetMap */
    located: z.number().int(),
    /** places shown using the AI's approximate coordinates */
    approximate: z.number().int(),
    /** stops whose start time was moved later to allow real travel time */
    retimed: z.number().int().optional(),
    estTotal: z.number(),
  }),
});

export type Place = z.infer<typeof Place>;
export type Day = z.infer<typeof Day>;
export type Itinerary = z.infer<typeof Itinerary>;

/** Distinct, colour-blind-friendly-ish colours for up to 10 days. */
export const DAY_COLORS = [
  "#0f766e",
  "#c2410c",
  "#7c3aed",
  "#0369a1",
  "#be123c",
  "#4d7c0f",
  "#a16207",
  "#1d4ed8",
  "#9d174d",
  "#334155",
];
export const dayColor = (day: number) => DAY_COLORS[(day - 1) % DAY_COLORS.length];

export function estimateTotal(days: { places: { estCost: number }[] }[]) {
  return days.reduce((sum, d) => sum + d.places.reduce((s, p) => s + p.estCost, 0), 0);
}

/** Calendar date of a given day number, or null if the trip has no start date. */
export function dayDate(startDate: string | null | undefined, day: number): string | null {
  if (!startDate) return null;
  const d = new Date(`${startDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + day - 1);
  return d.toISOString().slice(0, 10);
}
