// promptfoo provider for Phase 3: plan → trip health check → "Fix" every failing day (one round) → check again.
// Output: before/after summaries so assertions can score how often plans hold up against reality.
import { generateText, isStepCount, type ModelMessage } from "ai";
import { chatModel } from "../src/lib/ai/models";
import { systemPrompt } from "../src/lib/ai/prompt";
import { repairToolCall } from "../src/lib/ai/repair";
import { tools } from "../src/lib/ai/tools";
import type { Itinerary } from "../src/lib/itinerary/schema";
import { checkItinerary } from "../src/lib/reality/check";
import { fixRequest } from "../src/lib/reality/fix";

const lastPlan = (steps: Awaited<ReturnType<typeof generateText>>["steps"]) =>
  steps
    .flatMap((s) => s.toolResults)
    .filter((r) => r.toolName === "planItinerary")
    .at(-1)?.output as Itinerary | undefined;

export default class HealthProvider {
  id() {
    return "travel-companion:health";
  }

  async callApi(prompt: string) {
    try {
      const messages: ModelMessage[] = [{ role: "user", content: prompt }];
      const first = await generateText({
        model: chatModel(),
        system: systemPrompt(),
        messages,
        tools,
        repairToolCall,
        stopWhen: isStepCount(3),
        maxOutputTokens: 6000,
      });
      const plan = lastPlan(first.steps);
      if (!plan) return { output: JSON.stringify({ error: "no plan" }) };
      const before = await checkItinerary(plan);

      let after = before;
      let fixedPlan = plan;
      const failing = before.days.filter((d) => !d.ok);
      if (failing.length) {
        const request = failing.map((d) => fixRequest(d, plan.days[d.day - 1].places)).join("\n\n");
        const second = await generateText({
          model: chatModel(),
          system: systemPrompt(),
          messages: [...messages, ...first.response.messages, { role: "user", content: request }],
          tools,
          repairToolCall,
          stopWhen: isStepCount(3),
          maxOutputTokens: 6000,
        });
        fixedPlan = lastPlan(second.steps) ?? plan;
        after = await checkItinerary(fixedPlan);
      }
      const issues = (r: typeof before) =>
        r.days.flatMap((d) => d.issues.filter((i) => i.level !== "info").map((i) => `D${d.day}: ${i.message}`));
      return {
        output: JSON.stringify({
          startDate: plan.startDate,
          countryCode: plan.countryCode,
          days: plan.days.length,
          before: { ...before.summary, issues: issues(before) },
          after: { ...after.summary, issues: issues(after) },
          // debugging aid: the stops of days that still fail, with where we placed them and the travel legs
          failingDays: after.days
            .filter((d) => !d.ok)
            .map((d) => ({
              day: d.day,
              stops: fixedPlan.days[d.day - 1].places.map((p, i) => ({
                name: p.name,
                time: p.time,
                min: p.durationMinutes,
                coords: p.coords,
                src: p.coordsSource,
                ai: [p.approxLng, p.approxLat],
                travel: d.stops[i]?.travel,
              })),
            })),
        }),
      };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }
}
