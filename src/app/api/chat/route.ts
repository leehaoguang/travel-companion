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
import { checkChatLimit } from "@/lib/ratelimit";
import { getCurrentUser } from "@/lib/supabase/server";
import { flushTraces } from "@/lib/tracing";

// Long trips (8+ days) take ~45 s: AI writes the plan, then places are verified (capped at 20 s).
export const maxDuration = 120;

const Body = z.object({
  messages: z
    .array(z.custom<UIMessage>((m) => typeof m === "object" && m !== null))
    .min(1)
    .max(40),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });

  const user = await getCurrentUser();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limit = await checkChatLimit({ userId: user?.id, ip });
  if (!limit.ok) return new Response(limit.reason, { status: 429 });

  const result = streamText({
    model: chatModel(),
    system: systemPrompt(),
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
