// promptfoo provider: runs the REAL planning pipeline (same model chain, prompt, tool, repair and
// geocoding as the app) and returns the final itinerary as JSON for the assertions to score.
import { generateText, isStepCount } from "ai";
import { chatModel } from "../src/lib/ai/models";
import { systemPrompt } from "../src/lib/ai/prompt";
import { repairToolCall } from "../src/lib/ai/repair";
import { tools } from "../src/lib/ai/tools";

export default class TravelCompanionProvider {
  id() {
    return "travel-companion:planner";
  }

  async callApi(prompt: string) {
    const started = Date.now();
    try {
      const result = await generateText({
        model: chatModel(),
        system: systemPrompt(),
        prompt,
        tools,
        repairToolCall,
        stopWhen: isStepCount(4),
        maxOutputTokens: 6000,
      });
      const itinerary = result.steps
        .flatMap((s) => s.toolResults)
        .filter((r) => r.toolName === "planItinerary")
        .at(-1)?.output;
      return {
        output: JSON.stringify({ itinerary: itinerary ?? null, reply: result.text, ms: Date.now() - started }),
        tokenUsage: {
          prompt: result.totalUsage.inputTokens ?? 0,
          completion: result.totalUsage.outputTokens ?? 0,
          total: result.totalUsage.totalTokens ?? 0,
        },
      };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }
}
