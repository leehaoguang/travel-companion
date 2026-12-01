// promptfoo provider for Phase 4: plan a trip solo → re-plan it for a group (quiz answers + votes) →
// score fairness in code, and ask a second AI call (LLM-as-judge) whether any stop breaks someone's dealbreaker.
import { generateText, isStepCount, Output } from "ai";
import { z } from "zod";
import { chatModel } from "../src/lib/ai/models";
import { systemPrompt } from "../src/lib/ai/prompt";
import { repairToolCall } from "../src/lib/ai/repair";
import { tools } from "../src/lib/ai/tools";
import { groupFairness } from "../src/lib/group/fairness";
import type { Preferences, Traveller } from "../src/lib/group/preferences";
import type { PlaceVotes } from "../src/lib/group/replan";
import { planReturned, replanForGroup } from "../src/lib/group/run";
import type { Itinerary } from "../src/lib/itinerary/schema";

const P = (
  pace: Preferences["pace"],
  dailyBudget: number | null,
  i: [number, number, number, number, number, number, number],
  dealbreakers: string[],
): Preferences => ({
  pace,
  dailyBudget,
  interests: {
    food: i[0],
    culture: i[1],
    nature: i[2],
    nightlife: i[3],
    shopping: i[4],
    activity: i[5],
    relax: i[6],
  } as Preferences["interests"],
  dealbreakers,
});

// food, culture, nature, nightlife, shopping, activity, relax
const GROUPS: Record<string, Traveller[]> = {
  friends: [
    { userId: "m", name: "Mei", prefs: P("relaxed", null, [2, 1, 0, 2, 1, 0, 1], ["Vegetarian"]) },
    { userId: "a", name: "Arjun", prefs: P("balanced", null, [1, 2, 2, 0, 0, 1, 1], ["No hiking"]) },
    { userId: "h", name: "Hao", prefs: P("packed", null, [1, 2, 1, 1, 2, 2, 0], []) },
  ],
  family: [
    { userId: "d", name: "Dad", prefs: P("relaxed", null, [2, 2, 1, 0, 0, 0, 2], ["Avoid lots of stairs"]) },
    { userId: "k", name: "Kai", prefs: P("packed", null, [1, 0, 1, 1, 2, 2, 0], ["No museums"]) },
    { userId: "s", name: "Sara", prefs: P("balanced", null, [2, 1, 2, 0, 1, 1, 1], ["No seafood"]) },
  ],
  "tight-budget": [
    { userId: "l", name: "Lena", prefs: P("balanced", 30, [2, 2, 1, 0, 0, 1, 1], ["No bars"]) },
    { userId: "t", name: "Tom", prefs: P("balanced", 120, [1, 1, 1, 2, 1, 2, 0], []) },
  ],
};

const Violations = z.object({
  violations: z.array(z.object({ stop: z.string(), dealbreaker: z.string(), reason: z.string() })),
});

async function judge(plan: Itinerary, travellers: Traveller[]) {
  const rules = travellers.flatMap((t) => (t.prefs?.dealbreakers ?? []).map((d) => `${t.name}: ${d}`));
  if (!rules.length) return [];
  const stops = plan.days.flatMap((d) =>
    d.places.map((p) => `Day ${d.day} ${p.time} ${p.name} [${p.category}] ${p.note}`),
  );
  const { output } = await generateText({
    model: chatModel(),
    output: Output.object({ schema: Violations }),
    prompt: [
      "You are a strict reviewer. List every stop in this travel plan that clearly breaks a traveller's dealbreaker.",
      "Only list clear breaks (e.g. a seafood market for someone with 'No seafood', a hike for 'No hiking',",
      "a bar or nightclub for 'No bars', a museum for 'No museums', a famous long staircase for 'Avoid lots of stairs',",
      "a stop before 08:30 for 'No early starts', a meat-focused restaurant for 'Vegetarian'). Return an empty list if none.",
      "",
      "Dealbreakers:",
      ...rules,
      "",
      "Plan:",
      ...stops,
    ].join("\n"),
  });
  return output.violations;
}

export default class GroupProvider {
  id() {
    return "travel-companion:group";
  }

  async callApi(prompt: string, context: { vars: Record<string, string> }) {
    try {
      const travellers = GROUPS[context.vars.group];
      const solo = await generateText({
        model: chatModel(),
        system: systemPrompt(),
        messages: [{ role: "user", content: prompt }],
        tools,
        repairToolCall,
        stopWhen: [planReturned, isStepCount(4)],
        maxOutputTokens: 6000,
      });
      const base = solo.steps
        .flatMap((s) => s.toolResults)
        .filter((r) => r.toolName === "planItinerary")
        .at(-1)?.output as Itinerary | undefined;
      if (!base) return { output: JSON.stringify({ error: "no base plan" }) };

      // Optional votes: "Name:-1:2" = Name votes 👎 on the 2nd stop of day 1 (1-based).
      const withIds: Itinerary = {
        ...base,
        days: base.days.map((d) => ({
          ...d,
          places: d.places.map((p, i) => ({
            ...p,
            id: `00000000-0000-4000-8000-${String(d.day * 100 + i).padStart(12, "0")}`,
          })),
        })),
      };
      const votes: PlaceVotes[] = [];
      const downvotes = new Map<string, Set<string>>();
      let votedAgainst: string | null = null;
      for (const v of (context.vars.votes ?? "").split(",").filter(Boolean)) {
        const [name, value, stop] = v.split(":");
        const place = withIds.days[0].places[Number(stop) - 1];
        if (!place?.id) continue;
        const t = travellers.find((x) => x.name === name);
        votes.push({ placeId: place.id, up: value === "1" ? [name] : [], down: value === "-1" ? [name] : [] });
        if (value === "-1" && t) {
          downvotes.set(t.userId, new Set([place.name.toLowerCase()]));
          votedAgainst = place.name;
        }
      }

      const before = groupFairness(withIds, travellers, downvotes);
      const plan = await replanForGroup(withIds, travellers, votes, context.vars.instruction);
      const after = groupFairness(plan, travellers, downvotes);
      const [beforeViolations, violations] = await Promise.all([judge(withIds, travellers), judge(plan, travellers)]);
      const named = new Set(plan.days.flatMap((d) => d.places.flatMap((p) => p.forWhom ?? [])));

      return {
        output: JSON.stringify({
          before: before.score,
          after: after.score,
          people: after.people.map((p) => `${p.name} ${p.score}${p.overBudget ? " (over budget)" : ""}`),
          overBudget: after.people.filter((p) => p.overBudget).map((p) => p.name),
          violations,
          beforeViolations: beforeViolations.length,
          everyoneNamed: travellers.every((t) => named.has(t.name)),
          groupNote: plan.groupNote ?? null,
          votedAgainst,
          votedAgainstKept: votedAgainst
            ? plan.days.some((d) => d.places.some((p) => p.name.toLowerCase() === votedAgainst?.toLowerCase()))
            : false,
          days: plan.days.length,
          stops: plan.days.map((d) => d.places.map((p) => `${p.time} ${p.name} [${p.category}]`).join(" | ")),
        }),
      };
    } catch (e) {
      return { output: JSON.stringify({ error: String(e) }) };
    }
  }
}
