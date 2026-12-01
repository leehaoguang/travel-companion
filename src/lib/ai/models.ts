import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModelV4, LanguageModelV4Middleware } from "@ai-sdk/provider";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { wrapLanguageModel } from "ai";

/**
 * Free-tier model chain. Each entry is "provider:model". If a model fails before it starts
 * streaming (quota, outage, bad key), the next one is tried. Override with AI_MODELS.
 */
export const DEFAULT_CHAIN = "google:gemini-3.5-flash-lite,google:gemini-3.1-flash-lite,openrouter:openrouter/free";

export function parseChain(spec: string) {
  return spec
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entry) => {
      const i = entry.indexOf(":");
      if (i <= 0) throw new Error(`Bad AI_MODELS entry "${entry}" (expected provider:model)`);
      return { provider: entry.slice(0, i), model: entry.slice(i + 1) };
    });
}

function build({ provider, model }: { provider: string; model: string }): LanguageModelV4 | null {
  if (provider === "google") {
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    return apiKey ? (createGoogleGenerativeAI({ apiKey })(model) as LanguageModelV4) : null;
  }
  if (provider === "openrouter") {
    const apiKey = process.env.OPENROUTER_API_KEY;
    return apiKey ? (createOpenRouter({ apiKey }).chat(model) as unknown as LanguageModelV4) : null;
  }
  throw new Error(`Unknown AI provider "${provider}"`);
}

/** Middleware: on a failed call, retry the same request on the next model in the chain. */
export function fallbackMiddleware(rest: LanguageModelV4[]): LanguageModelV4Middleware {
  return {
    specificationVersion: "v4",
    async wrapGenerate({ doGenerate, params }) {
      try {
        return await doGenerate();
      } catch (err) {
        for (const [i, m] of rest.entries()) {
          try {
            return await m.doGenerate(params);
          } catch (e) {
            if (i === rest.length - 1) throw e;
          }
        }
        throw err;
      }
    },
    async wrapStream({ doStream, params }) {
      const attempts: Array<() => ReturnType<LanguageModelV4["doStream"]>> = [
        doStream,
        ...rest.map((m) => () => m.doStream(params)),
      ];
      let lastError: unknown;
      for (const attempt of attempts) {
        try {
          return await startedStream(await attempt());
        } catch (e) {
          lastError = e;
        }
      }
      throw lastError;
    },
  };
}

type StreamResult = Awaited<ReturnType<LanguageModelV4["doStream"]>>;
type StreamPart = StreamResult["stream"] extends ReadableStream<infer P> ? P : never;

/**
 * Providers often accept the request, then fail ("high demand", quota) as the first stream event.
 * Hold back chunks until real output arrives: if an error comes first, throw so the next model is tried.
 * Once output has started, the stream is passed through untouched.
 */
export async function startedStream(result: StreamResult): Promise<StreamResult> {
  const reader = result.stream.getReader();
  const buffered: StreamPart[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.type === "error") {
      reader.cancel().catch(() => {});
      throw value.error instanceof Error ? value.error : new Error(String(value.error));
    }
    buffered.push(value);
    if (
      value.type === "text-delta" ||
      value.type === "reasoning-delta" ||
      value.type === "tool-input-start" ||
      value.type === "tool-call"
    )
      break;
  }
  const stream = new ReadableStream<StreamPart>({
    start(controller) {
      for (const part of buffered) controller.enqueue(part);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
  return { ...result, stream };
}

export function chatModel(spec = process.env.AI_MODELS || DEFAULT_CHAIN): LanguageModelV4 {
  const models = parseChain(spec)
    .map(build)
    .filter((m): m is LanguageModelV4 => m !== null);
  if (models.length === 0) {
    throw new Error("No AI model configured. Set GOOGLE_GENERATIVE_AI_API_KEY or OPENROUTER_API_KEY.");
  }
  const [first, ...rest] = models;
  return rest.length ? wrapLanguageModel({ model: first, middleware: fallbackMiddleware(rest) }) : first;
}
