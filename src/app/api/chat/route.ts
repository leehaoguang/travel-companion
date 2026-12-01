import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { after } from "next/server";
import { z } from "zod";
import { chatModel } from "@/lib/ai/models";
import { SYSTEM_PROMPT } from "@/lib/ai/prompt";
import { checkChatLimit } from "@/lib/ratelimit";
import { getCurrentUser } from "@/lib/supabase/server";
import { flushTraces } from "@/lib/tracing";

export const maxDuration = 30;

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
    system: SYSTEM_PROMPT,
    messages: await convertToModelMessages(parsed.data.messages),
    maxOutputTokens: 1500,
    telemetry: { functionId: "chat" },
  });

  after(flushTraces);
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      // Provider errors are masked by default; give people something useful without leaking details.
      onError: () => "Our free AI models are busy right now. Please try again in a minute.",
    }),
  });
}
