import type { LanguageModelV4 } from "@ai-sdk/provider";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_CHAIN, fallbackMiddleware, parseChain } from "./models";

type StreamResult = Awaited<ReturnType<LanguageModelV4["doStream"]>>;

/** A fake provider stream made of the given parts. */
function streamOf(...parts: Array<Record<string, unknown>>): StreamResult {
  return {
    stream: new ReadableStream({
      start(c) {
        for (const p of parts) c.enqueue(p);
        c.close();
      },
    }),
  } as unknown as StreamResult;
}
const okStream = () => streamOf({ type: "stream-start", warnings: [] }, { type: "text-delta", id: "0", delta: "hi" });
const failingStream = () =>
  streamOf({ type: "stream-start", warnings: [] }, { type: "error", error: new Error("busy") });

async function readAll(result: StreamResult | undefined) {
  const parts: Array<{ type: string }> = [];
  const reader = (result as StreamResult).stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return parts;
    parts.push(value as { type: string });
  }
}

const params = {} as Parameters<LanguageModelV4["doStream"]>[0];
const run = (mw: ReturnType<typeof fallbackMiddleware>, doStream: () => Promise<StreamResult>) =>
  mw.wrapStream?.({ doStream, doGenerate: vi.fn(), params, model: {} as LanguageModelV4 });

describe("parseChain", () => {
  it("parses provider:model entries and keeps colons in model ids", () => {
    expect(parseChain("google:gemini-x, openrouter:vendor/model:free")).toEqual([
      { provider: "google", model: "gemini-x" },
      { provider: "openrouter", model: "vendor/model:free" },
    ]);
  });

  it("rejects entries without a provider", () => {
    expect(() => parseChain("gemini-x")).toThrow(/provider:model/);
  });

  it("default chain only uses free-tier providers", () => {
    for (const { provider } of parseChain(DEFAULT_CHAIN)) expect(["google", "openrouter"]).toContain(provider);
  });
});

describe("fallbackMiddleware", () => {
  it("uses the primary model when it works, without losing chunks", async () => {
    const backup = { doStream: vi.fn() } as unknown as LanguageModelV4;
    const res = await run(fallbackMiddleware([backup]), async () => okStream());
    expect((await readAll(res)).map((p) => p.type)).toEqual(["stream-start", "text-delta"]);
    expect(backup.doStream).not.toHaveBeenCalled();
  });

  it("falls back when the request itself is rejected", async () => {
    const backup = { doStream: vi.fn().mockResolvedValue(okStream()) } as unknown as LanguageModelV4;
    const res = await run(fallbackMiddleware([backup]), () => Promise.reject(new Error("quota")));
    expect((await readAll(res)).at(-1)?.type).toBe("text-delta");
    expect(backup.doStream).toHaveBeenCalledWith(params);
  });

  it("falls back when the stream opens but fails before any output (e.g. 'high demand')", async () => {
    const backup = { doStream: vi.fn().mockResolvedValue(okStream()) } as unknown as LanguageModelV4;
    const res = await run(fallbackMiddleware([backup]), async () => failingStream());
    expect((await readAll(res)).at(-1)?.type).toBe("text-delta");
    expect(backup.doStream).toHaveBeenCalledOnce();
  });

  it("throws the last error when every model fails", async () => {
    const broken = { doStream: vi.fn().mockResolvedValue(failingStream()) } as unknown as LanguageModelV4;
    await expect(run(fallbackMiddleware([broken]), () => Promise.reject(new Error("x")))).rejects.toThrow("busy");
  });
});
