# 0002 · AI provider chain with stream-aware fallback

**Context.** Free models are often overloaded. Gemini sometimes _accepts_ a request and then sends an error as the first stream event ("This model is currently experiencing high demand"). A plain `try/catch` around the request misses this, and the user just sees "An error occurred".

**Decision.** `src/lib/ai/models.ts` builds a chain from `AI_MODELS` (default: `gemini-3.5-flash-lite → gemini-3.1-flash-lite → openrouter/free`) and wraps the first model in AI SDK middleware that:

1. retries the next model if the request is rejected, and
2. **holds back the stream** (`startedStream`) until the first real output (text, reasoning or a tool call). If an error arrives first, it moves to the next model. After output has started, chunks pass straight through, so streaming feels the same.

If every model fails, the API returns a friendly "busy, try again in a minute" message instead of a masked error.

**Consequences.** The fallback is invisible to the UI and to tracing: Langfuse shows which model actually answered. It is covered by unit tests with fake provider streams (`models.test.ts`).
