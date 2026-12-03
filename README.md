# Travel Companion

**An AI that plans your trip with you and your friends, guides you while you travel, and turns it into a memory afterwards.** Free to use, built entirely on free tiers and open source.

### 🌏 Try it live: **[trip-companion-ai.vercel.app](https://trip-companion-ai.vercel.app)**

![An AI-planned 3-day Kyoto trip: chat on the left, numbered stops and routes on the map, day-by-day list](docs/screenshots/plan-light.png)

| Plan together: live votes                              | Shared expenses & settle up                   |
| ------------------------------------------------------ | --------------------------------------------- |
| ![Votes on each stop](docs/screenshots/trip-votes.png) | ![Money tab](docs/screenshots/trip-money.png) |

> **Status: all six phases complete and live.** The AI plans your trip day by day on a map, and then **checks it against reality**: real opening hours on those dates, travel time between every stop, public holidays and the weather. Problems are spelled out, and **Fix this day** repairs them. Plan together with friends: live votes, shared expenses, receipt scanning, settle up, and now **fair group planning**: everyone takes a 30-second taste quiz, each person sees how well the plan suits them, and the AI re-plans for the whole group (the owner approves). **On the day**, the Today tab knows what's next. **Running late / It's raining / Hungry now** fix the plan in one tap using real places open right now. Export to your calendar or Google Maps, see spending vs plan, and keep using it **offline**. **After the trip**, the AI writes your **travel journal** from what really happened (with your photos placed automatically), and you can share a **public trip page** that anyone can copy. The planner also **remembers your travel style**, so new plans fit you from the first message ([roadmap](docs/ROADMAP.md)).

📖 **New here? Read the [complete project guide](docs/PROJECT-GUIDE.md).** It covers what was built, how it works, the full stack diagram, every tool and why, and the skills each part demonstrates.

## What it does (and will do)

| Phase                       | What people get                                                                                                | Status  |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- | ------- |
| 0 · Foundations             | Sign in, chat with an AI travel planner, interactive map, dark mode, installable app                           | ✅ Done |
| 1 · Plan                    | "5 days in Tokyo, $1,500, food and quiet places" → a day-by-day itinerary on the map you can edit by chatting  | ✅ Done |
| 2 · Together & budget       | Plan with friends in real time, vote on places, scan receipts, split costs                                     | ✅ Done |
| 3 · Reality-checked plans   | A **trip health check** on every plan: opening hours, real travel times, holidays, weather, with one-tap fixes | ✅ Done |
| 4 · Fair group planning     | Taste quiz per traveller → one plan that's fair to everyone; votes re-shape the plan; budget per person        | ✅ Done |
| 5 · Live trip companion     | Running late / raining / hungry now re-plans the day; works offline; calendar & Maps export; spending vs plan  | ✅ Done |
| 6 · Memory & after the trip | Learns your travel style; auto travel journal; shareable trip pages; copy others' itineraries                  | ✅ Done |

## How it works

```mermaid
flowchart LR
  U[Browser / installable PWA] -->|chat, map| N[Next.js 16 on Vercel, Singapore]
  U -->|map tiles| OFM[(OpenFreeMap<br/>OpenStreetMap tiles)]
  N -->|auth + data, Row Level Security| S[(Supabase Postgres + PostGIS)]
  N -->|rate limit| R[(Upstash Redis)]
  N -->|AI SDK 7 + fallback chain + tool calling| G[Gemini free tier]
  N -->|verify places, cached| GEO[Photon → Nominatim<br/>OpenStreetMap geocoders]
  N -.->|if Gemini is busy| O[OpenRouter free models]
  N -->|OpenTelemetry traces| L[Langfuse]
  U -->|product analytics| P[PostHog]
  U & N -->|errors| SE[Sentry]
```

A few decisions worth calling out (full reasoning in [`docs/decisions`](docs/decisions)):

- **The AI plans by calling a tool.** It fills in a strict itinerary schema (Zod) instead of writing prose, so the plan can be drawn, saved and tested. Near-miss tool calls from free models are repaired in code instead of failing.
- **Every pin is verified.** Places are checked against OpenStreetMap through a fault-tolerant chain (cache → Photon → rate-limited Nominatim → simpler name → the AI's estimate marked "approximate"), with a circuit breaker and an 80 km sanity check.
- **AI quality is measured.** A promptfoo eval suite scores real itineraries on 7 checks; it caught a currency bug and a trip-length bug and went from 3/5 to 5/5 ([EVALS.md](docs/EVALS.md)).
- **Every plan is checked against reality.** Opening hours (OpenStreetMap), travel times (OSRM routing), weather (Open-Meteo) and holidays are checked for each stop; the AI picks places while code computes the timing; "Fix this day" feeds the facts back to the AI. Measured: days passing 67% → 83% after one fix.
- **Planning together, secured in the database.** Members, invite links, votes and expenses are all protected by Postgres Row Level Security, live updates go over private Realtime channels, and a 14-check SQL test proves a stranger can't see or touch a trip.
- **Receipts → expenses with AI vision.** A photo becomes a filled-in expense (structured output), checked by evals with deliberately tricky receipts.
- **Never a single point of AI failure.** A custom AI SDK middleware tries Gemini first and falls back to OpenRouter's free models, even when a provider accepts the request and _then_ fails mid-stream ("high demand"). Covered by unit tests.
- **Free-tier protection.** Per-user, per-guest and global daily rate limits (Upstash sliding windows) so one person can't drain the shared AI quota.
- **Security in the database, not just the app.** Every table has Postgres Row Level Security; users can only ever read their own trips, whatever the API code does.
- **Observable AI.** Every model call is traced (prompt, output, tokens, latency, which model answered) in Langfuse via OpenTelemetry.
- **Runs with zero config.** Each service turns on only when its keys exist, so the app starts locally with nothing but `pnpm dev`.

## Tech

| Area        | Tools                                                                                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| App         | Next.js 16 (App Router, Cache Components / Partial Prerendering, `proxy.ts`), React 19, TypeScript                                                                       |
| UI          | Tailwind CSS v4, shadcn/ui (Base UI), Streamdown for streaming markdown, next-themes                                                                                     |
| Maps        | MapLibre GL JS 6, OpenFreeMap vector tiles, Photon + Nominatim geocoding, GeoJSON routes                                                                                 |
| AI          | Vercel AI SDK 7 (tool calling, structured output, tool-call repair), Gemini (free tier), OpenRouter free models, custom fallback middleware, promptfoo evals             |
| Data & auth | Supabase (Postgres, PostGIS, transactional SQL functions, Auth with Google + magic link, RLS, Realtime + presence), Next.js Server Actions, Frankfurter (exchange rates) |
| Reliability | Upstash Redis rate limiting, Sentry, Langfuse (OpenTelemetry), PostHog                                                                                                   |
| Quality     | Biome (lint + format), Vitest, Playwright (desktop + mobile), GitHub Actions CI, Dependabot                                                                              |

## Run it locally

```bash
pnpm install
cp .env.example .env.local   # optional: the app runs without any keys
pnpm dev                     # http://localhost:3000
```

| Command                          | What it does                                                           |
| -------------------------------- | ---------------------------------------------------------------------- |
| `pnpm lint` / `pnpm format`      | Biome check / fix                                                      |
| `pnpm test`                      | Unit tests (Vitest)                                                    |
| `pnpm build && pnpm test:e2e`    | Production build + Playwright tests (desktop & mobile)                 |
| `pnpm db:push` / `pnpm db:types` | Apply migrations / regenerate DB types (needs `SUPABASE_ACCESS_TOKEN`) |

Database schema lives in [`supabase/migrations`](supabase/migrations). A scheduled GitHub Action pings the database twice a week so the free Supabase project never pauses.

## Learning log

This project is also how I learn new tools in public. See [LEARNING.md](LEARNING.md).

---

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors · Tiles by [OpenFreeMap](https://openfreemap.org)
