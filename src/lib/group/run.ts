import { generateText, isStepCount, type ModelMessage, type StopCondition, type ToolSet } from "ai";
import { chatModel } from "../ai/models";
import { systemPrompt } from "../ai/prompt";
import { repairToolCall } from "../ai/repair";
import { tools } from "../ai/tools";
import type { Itinerary } from "../itinerary/schema";
import { markExtras } from "./fairness";
import type { Traveller } from "./preferences";
import { type PlaceVotes, replanRequest, stillIn, votedOut } from "./replan";

/** Stop once planItinerary has returned a plan. A malformed call returns an error instead, and the AI gets to retry. */
export const planReturned: StopCondition<ToolSet> = ({ steps }) =>
  steps.at(-1)?.toolResults.some((r) => r.toolName === "planItinerary") ?? false;

/**
 * Ask the AI to re-plan a trip for the group with the planItinerary tool, which also verifies places on the map
 * and fixes timings (see lib/ai/tools.ts). We stop as soon as the plan arrives (no chat reply needed).
 * Not a *forced* tool call: in testing, forcing made Gemini fail and fall back to a much slower model (89 s vs 8 s).
 */
export async function replanForGroup(
  it: Itinerary,
  travellers: Traveller[],
  votes: PlaceVotes[],
  instruction?: string | null,
): Promise<Itinerary> {
  const messages: ModelMessage[] = [{ role: "user", content: replanRequest(it, travellers, votes, instruction) }];
  const ask = () =>
    generateText({
      model: chatModel(),
      system: systemPrompt(),
      messages,
      tools,
      repairToolCall,
      stopWhen: [planReturned, isStepCount(4)],
      maxOutputTokens: 8000,
      telemetry: { functionId: "replan" },
    });
  const lastPlan = (r: Awaited<ReturnType<typeof ask>>) =>
    r.steps
      .flatMap((s) => s.toolResults)
      .filter((x) => x.toolName === "planItinerary")
      .at(-1)?.output as Itinerary | undefined;

  const first = await ask();
  let plan = lastPlan(first);
  if (!plan) throw new Error("The AI didn't return a plan");

  // Check the result in code: if a stop the group voted out is still there, send it back once with that feedback.
  const kept = stillIn(plan, votedOut(it, votes));
  if (kept.length) {
    messages.push(...first.response.messages, {
      role: "user",
      content: `You kept ${kept.join("; ")}, which the group voted against. Replace ${kept.length === 1 ? "it" : "them"} with something different and call planItinerary again with the complete itinerary. Keep everything else the same.`,
    });
    plan = lastPlan(await ask()) ?? plan;
  }

  // Essential stops must fit the lowest daily budget in the group; anything pricier becomes an optional extra.
  const budgets = travellers.map((t) => t.prefs?.dailyBudget).filter((b): b is number => b != null && b > 0);
  return markExtras(plan, budgets.length ? Math.min(...budgets) : null).itinerary;
}
