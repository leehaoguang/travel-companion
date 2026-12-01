# 0004 · Row Level Security + layered rate limits

**Row Level Security.** Every table in `public` has RLS turned on. Policies tie rows to `auth.uid()` through `trips.owner_id`, so even a bug in an API route can't leak another person's trip. `profiles` rows are created by a `security definer` trigger on sign-up. The browser only ever holds the _publishable_ key.

**Rate limits** (`src/lib/ratelimit.ts`, Upstash):

| Who               | Limit                                              |
| ----------------- | -------------------------------------------------- |
| Signed-in user    | 30 chat messages / hour (sliding window)           |
| Guest (per IP)    | 8 / hour, then asked to sign in                    |
| Everyone combined | 800 / day, which protects the shared free AI quota |

`RATE_LIMIT_DISABLED=1` exists only for automated tests (set in `playwright.config.ts`).

**Auth.** Google sign-in (our own OAuth client, configured in Supabase) and email magic links. The Google consent screen was published ("In production") on 2026-12-01 with the live home page and `/privacy` page. It uses basic scopes only and has no logo, so no Google verification is required.
