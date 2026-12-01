# 0001 · Free-tier stack

**Context.** The project must be live, used by real people, and cost nothing to run, for years.

**Decision.**

- **Next.js 16 on Vercel (Hobby).** One codebase for UI and API routes, preview deploys per branch. The Hobby plan is for non-commercial use, which fits a personal project.
- **Supabase (Free).** Postgres with PostGIS for location queries, plus Auth and Realtime (needed in Phase 2). Free projects pause after about 7 idle days, so `.github/workflows/supabase-keepalive.yml` runs a real write twice a week.
- **AI on free tiers only.** Gemini via Google AI Studio first, OpenRouter's `openrouter/free` router as backup. Its key has a **$0 credit limit**, so it can never spend money.
- **Region.** Supabase and Upstash both run in Singapore (ap-southeast-1), close to the first users.

**Consequences.** Free quotas are the main scaling limit, which is why rate limiting ([0004](0004-security-and-quota.md)) and provider fallback ([0002](0002-ai-provider-fallback.md)) exist from day one. Gemini free-tier prompts may be used by Google to improve its products, so the UI tells people not to share sensitive information.
