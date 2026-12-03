import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { embedMany } from "ai";

/**
 * Phase 6: text → embedding (a list of 768 numbers that captures meaning), so "ramen" finds "noodle bar".
 * Gemini's embedding model is free on the AI Studio tier. Returns null when no key is set (memory still works,
 * just without "most relevant first").
 */
export const EMBED_DIMS = 768;

export async function embedTexts(
  values: string[],
  task: "RETRIEVAL_QUERY" | "RETRIEVAL_DOCUMENT" = "RETRIEVAL_DOCUMENT",
): Promise<number[][] | null> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey || values.length === 0) return values.length === 0 ? [] : null;
  try {
    const google = createGoogleGenerativeAI({ apiKey });
    const { embeddings } = await embedMany({
      model: google.embeddingModel("gemini-embedding-2"),
      values,
      maxParallelCalls: 2,
      providerOptions: { google: { outputDimensionality: EMBED_DIMS, taskType: task } },
    });
    return embeddings;
  } catch {
    return null;
  }
}

/** pgvector's text format: "[0.1,0.2,…]". */
export const toPgVector = (v: number[]) => `[${v.map((x) => Number(x.toFixed(6))).join(",")}]`;
