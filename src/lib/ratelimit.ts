import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Protects the free AI quota. Without Upstash configured (local dev) everything is allowed.
// RATE_LIMIT_DISABLED=1 is for automated tests only (set by playwright.config.ts); never set it in production.
const enabled =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN && process.env.RATE_LIMIT_DISABLED !== "1";
const redis = enabled ? Redis.fromEnv() : null;

const limiters = redis
  ? {
      user: new Ratelimit({ redis, prefix: "rl:chat:user", limiter: Ratelimit.slidingWindow(30, "1 h") }),
      anon: new Ratelimit({ redis, prefix: "rl:chat:anon", limiter: Ratelimit.slidingWindow(8, "1 h") }),
      global: new Ratelimit({ redis, prefix: "rl:chat:all", limiter: Ratelimit.fixedWindow(800, "1 d") }),
    }
  : null;

export async function checkChatLimit(key: { userId?: string; ip: string }) {
  if (!limiters) return { ok: true as const };
  const [global, own] = await Promise.all([
    limiters.global.limit("all"),
    key.userId ? limiters.user.limit(key.userId) : limiters.anon.limit(key.ip),
  ]);
  if (!global.success) return { ok: false as const, reason: "The app is very busy today. Please try again tomorrow." };
  if (!own.success) {
    return {
      ok: false as const,
      reason: key.userId
        ? "You've hit the hourly message limit. Please try again a bit later."
        : "Sign in to keep chatting. Guests get a few messages per hour.",
    };
  }
  return { ok: true as const };
}

// Health checks call several free public APIs (cached), so they get their own, more generous limit.
const checkLimiter = redis
  ? new Ratelimit({ redis, prefix: "rl:check", limiter: Ratelimit.slidingWindow(60, "1 h") })
  : null;

export async function checkHealthLimit(key: string) {
  if (!checkLimiter) return { ok: true as const };
  const r = await checkLimiter.limit(key);
  return r.success ? { ok: true as const } : { ok: false as const, reason: "Too many trip checks. Try again later." };
}
