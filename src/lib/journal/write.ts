import { generateText, Output } from "ai";
import { z } from "zod";
import { chatModel } from "../ai/models";
import type { JournalFacts } from "./facts";

/**
 * Phase 6 · the AI writes the travel journal from FACTS only (lib/journal/facts.ts).
 * Code checks the result: every day's "highlight" must be a stop from that day, or it's corrected.
 */
export const JournalDraft = z.object({
  title: z
    .string()
    .max(300)
    .describe(
      "A short (3-8 words), warm journal title, different from the plan's title, drawn from its real places or day themes",
    ),
  intro: z.string().max(1500).describe("2-3 sentences that set the scene for the whole trip"),
  days: z
    .array(
      z.object({
        day: z.number().int().min(1),
        highlight: z.string().max(300).describe("Exactly one stop name from that day's list: the day's highlight"),
        entry: z.string().max(2000).describe("3-4 sentences about the day, in order, using only the given facts"),
      }),
    )
    .max(10),
  closing: z.string().max(1200).describe("1-2 sentences to close the journal"),
});
export type JournalDraft = z.infer<typeof JournalDraft>;

/** Trim to a length at a word boundary, with "…". */
export function clip(text: string, max: number) {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).replace(/[\s,;:.-]+$/, "")}…`;
}

export type JournalDay = JournalDraft["days"][number] & {
  date: string | null;
  title: string;
  stops: string[];
  km: number;
};
export type Journal = Omit<JournalDraft, "days"> & {
  days: JournalDay[];
  stats: JournalFacts["stats"];
  writtenAt: string;
};

export function journalPrompt(f: JournalFacts) {
  const lines = f.days.map((d) =>
    [
      `Day ${d.day}${d.date ? ` (${d.date})` : ""}: "${d.title}". About ${d.km} km between stops.`,
      ...d.stops.map(
        (s) =>
          `  - ${s.name} [${s.category}]${s.favourite ? (f.travellers > 1 ? " ★ group favourite" : " ★ favourite") : ""}${s.photos ? `, ${s.photos} photo(s)` : ""}` +
          `${s.note ? `. Plan note: ${s.note}` : ""}${s.captions.length ? `. Photo captions: ${s.captions.map((c) => `"${c}"`).join(", ")}` : ""}`,
      ),
      d.skipped.length ? `  (Skipped: ${d.skipped.join(", ")})` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return `Write a short travel journal for this trip to ${f.destination} ("${f.title}"), for ${
    f.travellers > 1 ? `a group of ${f.travellers}` : "a solo traveller"
  }.

FACTS (the only things you may state as having happened):
${lines.join("\n")}

Rules:
- Write in the first person${f.travellers > 1 ? ' plural ("we")' : ' ("I")'}, warm and specific, past tense. No names of people.
- Use ONLY the facts above: the stops, their order, the plan notes, photo captions and favourites. Do not invent weather, meals, prices, encounters, feelings about specific food, or anything else not given. General, safe colour is fine ("the lanes were quiet in the morning" is NOT fine unless a fact says so).
- Never mention skipped stops as visited. Mention photos or cameras only where a stop has photos.
- One entry per day, in order. Each day's highlight must be exactly one of that day's stop names; prefer a ★ favourite or the stop with the most photos.
- Don't recite numbers like distances or counts; they're shown separately. Keep it short and easy to read.`;
}

/** Fix what the AI got wrong, in code: highlights not from that day, missing or extra days. */
export function checkJournal(draft: JournalDraft, f: JournalFacts): Journal {
  const days = f.days.map((d) => {
    const got = draft.days.find((x) => x.day === d.day);
    const names = d.stops.map((s) => s.name);
    const valid = got && names.some((n) => n.toLowerCase() === got.highlight.trim().toLowerCase());
    const fallback =
      d.stops.find((s) => s.favourite)?.name ??
      [...d.stops].sort((a, b) => b.photos - a.photos)[0]?.name ??
      names[0] ??
      d.title;
    return {
      day: d.day,
      date: d.date,
      title: d.title,
      stops: names,
      km: d.km,
      highlight: valid
        ? (names.find((n) => n.toLowerCase() === got.highlight.trim().toLowerCase()) as string)
        : fallback,
      entry: clip(got?.entry ?? "", 900) || `We visited ${names.join(", ")}.`,
    };
  });
  return {
    // Generous limits for the AI (so a long answer isn't a failure), trimmed here for the page.
    title: clip(draft.title, 90),
    intro: clip(draft.intro, 600),
    closing: clip(draft.closing, 400),
    days,
    stats: f.stats,
    writtenAt: new Date().toISOString(),
  };
}

export async function writeJournal(f: JournalFacts): Promise<Journal> {
  const { output } = await generateText({
    model: chatModel(),
    output: Output.object({ schema: JournalDraft }),
    maxOutputTokens: 3000,
    system: "You are a thoughtful travel writer. You never invent facts.",
    prompt: journalPrompt(f),
    telemetry: { functionId: "journal" },
  });
  return checkJournal(output, f);
}
