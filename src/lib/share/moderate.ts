import { generateText, Output } from "ai";
import { z } from "zod";
import { chatModel } from "../ai/models";

/**
 * Phase 6 · moderation before a trip page goes public. An AI check (structured output) for content that
 * shouldn't be published. It fails closed: if the check can't run, nothing is published.
 * Deliberately permissive for normal travel: bars, shooting ranges, red-light district walks and wine tastings are fine.
 */
export const PROBLEMS = ["hate", "harassment", "sexual", "violence", "illegal", "spam", "personal_info"] as const;

export const ModerationResult = z.object({
  allowed: z.boolean().describe("true if this is fine to show publicly as a travel itinerary"),
  problems: z.array(z.enum(PROBLEMS)).max(7).describe("Which problems were found; empty if allowed"),
  explanation: z
    .string()
    .max(200)
    .describe("One short, polite sentence for the author if not allowed; empty if allowed"),
});
export type ModerationResult = z.infer<typeof ModerationResult>;

export const PROBLEM_LABELS: Record<(typeof PROBLEMS)[number], string> = {
  hate: "hateful content",
  harassment: "insults or harassment",
  sexual: "sexual content",
  violence: "violent content",
  illegal: "something illegal",
  spam: "advertising or spam",
  personal_info: "someone's personal details",
};

export function moderationPrompt(texts: string[]) {
  return `A traveller wants to publish this trip itinerary on a public page that anyone can read and copy.
Decide whether it is OK to publish. Block ONLY clear problems:
- hate: attacks on people for who they are
- harassment: insults or demeaning content about real people
- sexual: sexual content (normal nightlife is fine)
- violence: threats or glorified violence (museums about war, shooting ranges, martial arts are fine)
- illegal: promoting clearly illegal activity (buying drugs, trespassing, scams)
- spam: advertising, promo codes, "book with us", affiliate pitches, links
- personal_info: phone numbers, addresses of private homes, or details that identify a private person
Normal travel content, bars, alcohol, casinos where legal, honest negative opinions about places, and jokes are ALLOWED.

TEXT (one item per line):
${texts.map((t) => `- ${t.replace(/\s+/g, " ").slice(0, 300)}`).join("\n")}`;
}

export async function moderate(texts: string[]): Promise<ModerationResult> {
  const { output } = await generateText({
    model: chatModel(),
    output: Output.object({ schema: ModerationResult }),
    maxOutputTokens: 300,
    temperature: 0,
    prompt: moderationPrompt(texts.slice(0, 120)),
    telemetry: { functionId: "moderate" },
  });
  // Belt and braces: "not allowed" without a reason is treated as allowed only if no problems were named.
  return output.allowed || output.problems.length === 0 ? { allowed: true, problems: [], explanation: "" } : output;
}
