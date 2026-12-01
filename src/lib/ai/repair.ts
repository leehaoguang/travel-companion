import type { LanguageModelV4ToolCall } from "@ai-sdk/provider";
import type { ToolCallRepairFunction, ToolSet } from "ai";
import { ItineraryInput } from "../itinerary/schema";

/**
 * Free models sometimes produce *almost* valid itineraries: a missing title, a key like "-destination",
 * "9:00" instead of "09:00", a note that's too long. Instead of failing (and making the model retry,
 * which costs time and quota), fix these small mistakes deterministically, no extra AI call needed.
 * If the result still doesn't match the schema we give up and let the model retry as usual.
 */
export function repairItineraryInput(raw: unknown): unknown {
  const fixKeys = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(fixKeys);
    if (v && typeof v === "object") {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).map(([k, val]) => [k.replace(/^[^A-Za-z]+/, ""), fixKeys(val)]),
      );
    }
    return v;
  };
  const it = fixKeys(raw) as Record<string, unknown>;
  if (!it || typeof it !== "object") return raw;

  const destination = typeof it.destination === "string" ? it.destination : "";
  if (typeof it.title !== "string" || !it.title.trim()) it.title = destination ? `Trip to ${destination}` : "Your trip";
  if (!Array.isArray(it.tips)) it.tips = [];
  if (it.budgetTotal === undefined) it.budgetTotal = null;
  if (it.startDate === undefined || (typeof it.startDate === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(it.startDate)))
    it.startDate = null;
  if (typeof it.countryCode === "string") it.countryCode = it.countryCode.toUpperCase().slice(0, 2);
  if (it.countryCode === undefined) it.countryCode = null;
  if (typeof it.currency === "string") it.currency = it.currency.toUpperCase().slice(0, 3);
  it.title = String(it.title).slice(0, 100);
  it.tips = (it.tips as unknown[])
    .filter((t) => typeof t === "string")
    .map((t) => (t as string).slice(0, 200))
    .slice(0, 5);

  if (Array.isArray(it.days)) {
    it.days = it.days.map((d: Record<string, unknown>, di: number) => ({
      ...d,
      day: typeof d.day === "number" && d.day >= 1 ? d.day : di + 1,
      title: typeof d.title === "string" ? d.title.slice(0, 80) : `Day ${di + 1}`,
      places: Array.isArray(d.places)
        ? d.places.slice(0, 8).map((p: Record<string, unknown>) => ({
            ...p,
            time: normalizeTime(p.time),
            note: typeof p.note === "string" ? p.note.slice(0, 240) : "",
            durationMinutes:
              typeof p.durationMinutes === "number" ? Math.min(720, Math.max(10, Math.round(p.durationMinutes))) : 60,
            estCost: typeof p.estCost === "number" && p.estCost >= 0 ? p.estCost : 0,
          }))
        : d.places,
    }));
  }
  return it;
}

function normalizeTime(t: unknown) {
  if (typeof t !== "string") return "09:00";
  const m = t.trim().match(/^(\d{1,2})[:.h](\d{2})/);
  if (!m) return "09:00";
  const h = Math.min(23, Number(m[1]));
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/** AI SDK hook: called when a tool call doesn't match its schema. */
export const repairToolCall: ToolCallRepairFunction<ToolSet> = async ({ toolCall, error }) => {
  if (toolCall.toolName !== "planItinerary" || error.name === "AI_NoSuchToolError") return null;
  try {
    const raw = typeof toolCall.input === "string" ? JSON.parse(toolCall.input) : toolCall.input;
    const fixed = ItineraryInput.safeParse(repairItineraryInput(raw));
    if (!fixed.success) return null;
    return { ...toolCall, input: JSON.stringify(fixed.data) } satisfies LanguageModelV4ToolCall;
  } catch {
    return null;
  }
};
