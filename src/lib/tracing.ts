import { LangfuseSpanProcessor } from "@langfuse/otel";

// Langfuse receives AI SDK spans (prompts, outputs, tokens, latency) via OpenTelemetry.
export const langfuseProcessor =
  process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY
    ? new LangfuseSpanProcessor({ exportMode: "immediate" })
    : null;

/** Serverless functions freeze after responding; flush spans first. */
export async function flushTraces() {
  await langfuseProcessor?.forceFlush();
}
