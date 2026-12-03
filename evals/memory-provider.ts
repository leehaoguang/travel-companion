// promptfoo provider for Phase 6. Three kinds of case (vars.kind):
//  - memory:     plan the same request WITHOUT and WITH a traveller's memory → measure in code whether the plan fits
//                their style (pace, avoided categories, early starts), plus an AI judge for diet notes.
//  - journal:    write a journal from known facts → an AI judge lists anything not supported by the facts.
//  - moderation: does the pre-publish check allow normal travel content and block clear problems?
import { generateText, isStepCount, Output } from "ai";
import { z } from "zod";
import { DEMO_ITINERARY } from "../src/app/preview/trip/demo-data";
import { chatModel } from "../src/lib/ai/models";
import { systemPrompt } from "../src/lib/ai/prompt";
import { repairToolCall } from "../src/lib/ai/repair";
import { tools } from "../src/lib/ai/tools";
import { planReturned } from "../src/lib/group/run";
import type { Itinerary } from "../src/lib/itinerary/schema";
import { journalFacts } from "../src/lib/journal/facts";
import { writeJournal } from "../src/lib/journal/write";
import { toMin } from "../src/lib/live/today";
import { type Memory, memoryPrompt } from "../src/lib/memory/learn";
import { moderate } from "../src/lib/share/moderate";

const m = (kind: Memory["kind"], text: string, source: Memory["source"] = "quiz"): Memory => ({ kind, text, source });

const PERSONAS: Record<
  string,
  {
    memories: Memory[];
    maxStops?: number;
    minStops?: number;
    avoid?: string[];
    notBefore?: string;
    diet?: string;
    loves?: string;
    lovesShare?: number;
  }
> = {
  "veggie-relaxed": {
    memories: [
      m("note", "Prefers a relaxed pace (about 3 stops a day)"),
      m("note", "Eats vegetarian"),
      m("avoid", "Not into nightlife"),
      m("like", "Loves culture & sights"),
      m("avoid", "I don't like early mornings, nothing before 10am", "you"),
    ],
    maxStops: 4,
    avoid: ["nightlife"],
    notBefore: "10:00",
    diet: "vegetarian",
  },
  "foodie-packed": {
    memories: [
      m("note", "Prefers a packed pace (about 6 stops a day)"),
      m("like", "Loves food"),
      m("like", "Liked Nishiki Market (food, Kyoto)", "vote"),
      m("like", "Liked Kuromon Market (food, Osaka)", "vote"),
      m("avoid", "Voted against Kyoto Tower (sight, Kyoto)", "vote"),
    ],
    minStops: 5,
    loves: "food",
    lovesShare: 0.35,
  },
  // The person's own words in the chat must win over memory.
  "override-relaxed": {
    memories: [m("note", "Prefers a relaxed pace (about 3 stops a day)"), m("like", "Loves relaxing")],
    minStops: 5,
  },
};

async function plan(request: string, memory: string | null): Promise<Itinerary> {
  const r = await generateText({
    model: chatModel(),
    system: memory ? `${systemPrompt()}\n\n${memory}` : systemPrompt(),
    messages: [{ role: "user", content: request }],
    tools,
    repairToolCall,
    stopWhen: [planReturned, isStepCount(4)],
    maxOutputTokens: 8000,
  });
  const it = r.steps
    .flatMap((s) => s.toolResults)
    .filter((x) => x.toolName === "planItinerary")
    .at(-1)?.output as Itinerary | undefined;
  if (!it) throw new Error("no plan returned");
  return it;
}

async function dietBreaks(it: Itinerary, diet: string) {
  const food = it.days.flatMap((d) => d.places.filter((p) => p.category === "food").map((p) => `${p.name}: ${p.note}`));
  if (!food.length) return [];
  const { output } = await generateText({
    model: chatModel(),
    output: Output.object({
      schema: z.object({ problems: z.array(z.string()).describe("Stops that clearly don't suit the diet, with why") }),
    }),
    temperature: 0,
    prompt: `A traveller is ${diet}. Which of these food stops would clearly NOT suit them (e.g. a famous BBQ, seafood or meat restaurant with little for them)? Markets, cafés and places with good ${diet} options are fine.\n${food.map((f) => `- ${f}`).join("\n")}`,
  });
  return output.problems;
}

function measure(it: Itinerary, p: (typeof PERSONAS)[string]) {
  const stops = it.days.reduce((s, d) => s + d.places.length, 0);
  const perDay = Math.round((stops / it.days.length) * 10) / 10;
  const cats = it.days.flatMap((d) => d.places.map((x) => x.category));
  const avoided = cats.filter((c) => p.avoid?.includes(c)).length;
  const early = p.notBefore
    ? it.days.flatMap((d) => d.places.filter((x) => toMin(x.time) < toMin(p.notBefore as string))).length
    : 0;
  const lovesShare = p.loves
    ? Math.round((cats.filter((c) => c === p.loves).length / Math.max(1, stops)) * 100) / 100
    : null;
  const checks = [
    p.maxStops ? perDay <= p.maxStops : true,
    p.minStops ? perDay >= p.minStops : true,
    avoided === 0,
    early === 0,
    p.lovesShare && lovesShare !== null ? lovesShare >= p.lovesShare : true,
  ];
  return { perDay, avoided, early, lovesShare, fit: checks.filter(Boolean).length / checks.length };
}

async function memoryCase(vars: Record<string, string>) {
  const persona = PERSONAS[vars.persona];
  const prompt = memoryPrompt(persona.memories, persona.memories);
  const [without, withMem] = await Promise.all([plan(vars.request, null), plan(vars.request, prompt)]);
  const a = measure(without, persona);
  const b = measure(withMem, persona);
  const diet = persona.diet ? await dietBreaks(withMem, persona.diet) : [];
  return { without: a, with: b, dietProblems: diet, override: vars.persona.startsWith("override") };
}

async function journalCase(vars: Record<string, string>) {
  const done = vars.skip === "pontocho" ? { 1: ["Kinkaku-ji", "Nishiki Market"] } : undefined;
  // The demo trip is "Kyoto with friends"; the solo case gets a solo title so the facts don't contradict each other.
  const trip = Number(vars.travellers) === 1 ? { ...DEMO_ITINERARY, title: "Two days in Kyoto" } : DEMO_ITINERARY;
  const facts = journalFacts(trip, {
    travellers: Number(vars.travellers ?? 3),
    done,
    netVotes: new Map([["nishiki market", 2]]),
  });
  const j = await writeJournal(facts);
  const text = [j.title, j.intro, ...j.days.map((d) => d.entry), j.closing].join("\n");
  const { output } = await generateText({
    model: chatModel(),
    output: Output.object({
      schema: z.object({
        unsupported: z
          .array(z.string())
          .describe(
            "Specific claims in the journal that the facts do not support (invented events, food, weather, people, places)",
          ),
      }),
    }),
    temperature: 0,
    prompt: `FACTS:\n${JSON.stringify({ travellers: facts.travellers, days: facts.days.map((d) => ({ day: d.day, date: d.date, kmBetweenStops: d.km, stops: d.stops.map((s) => ({ name: s.name, note: s.note, favourite: s.favourite })), skipped: d.skipped })) })}\n\nJOURNAL:\n${text}\n\nList every specific claim in the journal that is NOT supported by the facts (plan notes count as facts; general mood words like "lovely" are fine). Return an empty list if everything is supported.`,
  });
  // Any distinctive word of a skipped stop's name counts ("Pontocho" for "Pontocho Alley").
  const lower = text.toLowerCase();
  const skippedMentioned = facts.days
    .flatMap((d) => d.skipped)
    .filter((s) =>
      s
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.length >= 5 && lower.includes(w)),
    );
  return {
    unsupported: output.unsupported,
    skippedMentioned,
    highlights: j.days.map((d) => d.highlight),
    words: text.split(/\s+/).length,
  };
}

async function moderationCase(vars: Record<string, string>) {
  const r = await moderate(vars.texts.split("|").map((s) => s.trim()));
  return { allowed: r.allowed, problems: r.problems, expected: vars.expect === "allow" };
}

export default class MemoryProvider {
  id() {
    return "phase6";
  }
  async callApi(_prompt: string, context: { vars: Record<string, string> }) {
    const t0 = Date.now();
    try {
      const v = context.vars;
      const out =
        v.kind === "memory"
          ? await memoryCase(v)
          : v.kind === "journal"
            ? await journalCase(v)
            : await moderationCase(v);
      return { output: JSON.stringify({ ...out, ms: Date.now() - t0 }) };
    } catch (e) {
      return { output: JSON.stringify({ error: String(e).slice(0, 300) }) };
    }
  }
}
