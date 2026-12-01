import { Redis } from "@upstash/redis";

const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? Redis.fromEnv() : null;
const memory = new Map<string, { value: unknown; until: number }>();

/**
 * Cache a JSON-able result (memory + Upstash Redis). `load` errors are never cached,
 * so a flaky public API is simply retried next time.
 */
export async function cachedJson<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const hit = memory.get(key);
  if (hit && hit.until > Date.now()) return hit.value as T;
  try {
    const stored = await redis?.get<{ v: T }>(key);
    if (stored && typeof stored === "object" && "v" in stored) {
      memory.set(key, { value: stored.v, until: Date.now() + ttlSeconds * 1000 });
      return stored.v;
    }
  } catch {
    // best effort
  }
  const value = await load();
  memory.set(key, { value, until: Date.now() + ttlSeconds * 1000 });
  redis?.set(key, { v: value }, { ex: ttlSeconds }).catch(() => {});
  return value;
}

/** Test helper. */
export function __clearRealityCache() {
  memory.clear();
}

/** Read only: the cached value, or undefined if absent. */
export async function getCached<T>(key: string): Promise<T | undefined> {
  const hit = memory.get(key);
  if (hit && hit.until > Date.now()) return hit.value as T;
  try {
    const stored = await redis?.get<{ v: T }>(key);
    if (stored && typeof stored === "object" && "v" in stored) return stored.v;
  } catch {
    // best effort
  }
  return undefined;
}

export function setCached<T>(key: string, value: T, ttlSeconds: number) {
  memory.set(key, { value, until: Date.now() + ttlSeconds * 1000 });
  redis?.set(key, { v: value }, { ex: ttlSeconds }).catch(() => {});
}
