# Travel Companion

**An AI that plans your trip with you and your friends, guides you while you travel, and turns it into a memory afterwards.** Free to use, built entirely on free tiers and open source.

### 🌏 Try it live: **[trip-companion-ai.vercel.app](https://trip-companion-ai.vercel.app)**

![Planning a trip: chat on the left, live map on the right](docs/screenshots/plan-light.png)

> **Status: Phase 0 (foundations) complete and live.** You can sign in, chat with the AI about a trip, and explore the map. Next up, Phase 1: the AI builds a real day-by-day itinerary and draws it on the map.

📖 **New here? Read the [complete project guide](docs/PROJECT-GUIDE.md).** It covers what was built, how it works, the full stack diagram, every tool and why, and the skills each part demonstrates.

## What it does (and will do)

| Phase                 | What people get                                                                                               | Status  |
| --------------------- | ------------------------------------------------------------------------------------------------------------- | ------- |
| 0 · Foundations       | Sign in, chat with an AI travel planner, interactive map, dark mode, installable app                          | ✅ Done |
| 1 · Plan              | "5 days in Tokyo, $1,500, food and quiet places" → a day-by-day itinerary on the map you can edit by chatting | Next    |
| 2 · Together & budget | Plan with friends in real time, vote on places, scan receipts, split costs                                    | Planned |
| 3 · On the trip       | "Hungry, raining, near Shibuya" suggestions; point your camera at a menu to translate it; voice guide         | Planned |
| 4 · Offline & memory  | Works without data abroad; learns your travel style                                                           | Planned |
| 5 · After the trip    | Auto travel journal, shareable trip pages, copy other people's itineraries                                    | Planned |

## How it works

```mermaid
flowchart LR
  U[Browser / installable PWA] -->|chat, map| N[Next.js 16 on Vercel, Singapore]
  U -->|map tiles| OFM[(OpenFreeMap<br/>OpenStreetMap tiles)]
  N -->|auth + data, Row Level Security| S[(Supabase Postgres + PostGIS)]
  N -->|rate limit| R[(Upstash Redis)]
  N -->|AI SDK 7 + fallback chain| G[Gemini free tier]
  N -.->|if Gemini is busy| O[OpenRouter free models]
  N -->|OpenTelemetry traces| L[Langfuse]
  U -->|product analytics| P[PostHog]
  U & N -->|errors| SE[Sentry]
```

A few decisions worth calling out (full reasoning in [`docs/decisions`](docs/decisions)):

- **Never a single point of AI failure.** A custom AI SDK middleware tries Gemini first and falls back to OpenRouter's free models, even when a provider accepts the request and _then_ fails mid-stream ("high demand"). Covered by unit tests.
- **Free-tier protection.** Per-user, per-guest and global daily rate limits (Upstash sliding windows) so one person can't drain the shared AI quota.
- **Security in the database, not just the app.** Every table has Postgres Row Level Security; users can only ever read their own trips, whatever the API code does.
- **Observable AI.** Every model call is traced (prompt, output, tokens, latency, which model answered) in Langfuse via OpenTelemetry.
- **Runs with zero config.** Each service turns on only when its keys exist, so the app starts locally with nothing but `pnpm dev`.

## Tech

| Area        | Tools                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------- |
| App         | Next.js 16 (App Router, Cache Components / Partial Prerendering, `proxy.ts`), React 19, TypeScript |
| UI          | Tailwind CSS v4, shadcn/ui (Base UI), Streamdown for streaming markdown, next-themes               |
| Maps        | MapLibre GL JS 6, OpenFreeMap vector tiles (OpenStreetMap data)                                    |
| AI          | Vercel AI SDK 7, Gemini (free tier), OpenRouter free models, custom fallback middleware            |
| Data & auth | Supabase (Postgres, PostGIS, Auth with Google + magic link, RLS)                                   |
| Reliability | Upstash Redis rate limiting, Sentry, Langfuse (OpenTelemetry), PostHog                             |
| Quality     | Biome (lint + format), Vitest, Playwright (desktop + mobile), GitHub Actions CI, Dependabot        |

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
