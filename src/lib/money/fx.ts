import { Redis } from "@upstash/redis";

/**
 * Currency conversion with Frankfurter (https://frankfurter.dev): free, open source, no key,
 * daily European Central Bank reference rates (~30 currencies). Cached for 6 hours.
 */
const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? Redis.fromEnv() : null;
const memory = new Map<string, { rate: number; at: number }>();
const TTL_S = 6 * 60 * 60;

export class UnsupportedCurrencyError extends Error {}

/** How many `to` you get for 1 `from` (e.g. USD→JPY ≈ 160). */
export async function getRate(from: string, to: string, fetchImpl: typeof fetch = fetch): Promise<number> {
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  if (f === t) return 1;
  const key = `${f}${t}`;
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < TTL_S * 1000) return hit.rate;
  try {
    const cachedRate = await redis?.get<number>(`fx:v1:${key}`);
    if (typeof cachedRate === "number") {
      memory.set(key, { rate: cachedRate, at: Date.now() });
      return cachedRate;
    }
  } catch {
    // cache is best-effort
  }

  const res = await fetchImpl(`https://api.frankfurter.dev/v1/latest?base=${f}&symbols=${t}`, {
    signal: AbortSignal.timeout(6000),
  });
  if (res.status === 404 || res.status === 422) throw new UnsupportedCurrencyError(`${f}→${t} isn't supported`);
  if (!res.ok) throw new Error(`Frankfurter ${res.status}`);
  const json = (await res.json()) as { rates?: Record<string, number> };
  const rate = json.rates?.[t];
  if (!rate) throw new UnsupportedCurrencyError(`${f}→${t} isn't supported`);

  memory.set(key, { rate, at: Date.now() });
  redis?.set(`fx:v1:${key}`, rate, { ex: TTL_S }).catch(() => {});
  return rate;
}

/** Round money to 2 decimals the same way everywhere. */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
