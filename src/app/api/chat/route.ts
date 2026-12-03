import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  InvalidToolInputError,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { after } from "next/server";
import { z } from "zod";
import { chatModel } from "@/lib/ai/models";
import { systemPrompt } from "@/lib/ai/prompt";
import { repairToolCall } from "@/lib/ai/repair";
import { tools } from "@/lib/ai/tools";
import { recallForRequest, syncMemories } from "@/lib/memory/sync";
import { checkChatLimit } from "@/lib/ratelimit";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { flushTraces } from "@/lib/tracing";

// Long trips (8+ days) take ~45 s: AI writes the plan, then places are verified (capped at 20 s).
export const maxDuration = 120;

const Body = z.object({
  messages: z
    .array(z.custom<UIMessage>((m) => typeof m === "object" && m !== null))
    .min(1)
    .max(40),
  /** Phase 6: personalise with the signed-in person's travel-style memory (default on; they can switch it off). */
  useMemory: z.boolean().optional(),
});

/** The person's recent words, used to pick the memories that matter for this request. */
function requestText(messages: UIMessage[]) {
  return messages
    .filter((m) => m.role === "user")
    .slice(-3)
    .flatMap((m) => m.parts.map((p) => (p.type === "text" ? p.text : "")))
    .join("\n");
}

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });

  const user = await getCurrentUser();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limit = await checkChatLimit({ userId: user?.id, ip });
  if (!limit.ok) return new Response(limit.reason, { status: 429 });

  // Phase 6: what we've learned about this traveller, most relevant to this request first.
  let memory: string | null = null;
  if (user && parsed.data.useMemory !== false) {
    const db = await createClient();
    memory = (await recallForRequest(db, user.id, requestText(parsed.data.messages)).catch(() => null))?.prompt ?? null;
    // Learn from new votes / quiz answers / trips for next time (after the reply, so it never slows it down).
    if (parsed.data.messages.length === 1) after(() => syncMemories(db, user.id).catch(() => {}));
  }

  const result = streamText({
    model: chatModel(),
    system: memory ? `${systemPrompt()}\n\n${memory}` : systemPrompt(),
    messages: await convertToModelMessages(parsed.data.messages),
    tools,
    // Fix small formatting mistakes in the AI's itinerary instead of failing (see lib/ai/repair.ts).
    repairToolCall,
    // Plan (tool call) → read the tool summary → write a short reply. Allow one retry/edit.
    stopWhen: isStepCount(4),
    maxOutputTokens: 6000,
    telemetry: { functionId: "chat" },
  });

  after(flushTraces);
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      // Provider errors are masked by default; give people something useful without leaking details.
      onError: (e) =>
        InvalidToolInputError.isInstance(e)
          ? "The plan came back malformed; asking the AI to fix it…"
          : "Our free AI models are busy right now. Please try again in a minute.",
    }),
  });
}
