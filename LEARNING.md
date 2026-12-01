# Learning log

What each phase taught me: the new tools, and the things that surprised me. Useful for interviews.

## Phase 0 · Foundations (Nov 30 – Dec 1, 2026)

**New tools**

- **Next.js 16**: `proxy.ts` replaces `middleware.ts`. Cache Components give Partial Prerendering by default: the page shell is static and the signed-in user menu streams in inside `<Suspense>`.
- **Tailwind v4**: configuration lives in CSS (`@theme`, `@source`), with no `tailwind.config.js`.
- **shadcn/ui on Base UI**, plus the new `cn` package (a compiled replacement for clsx + tailwind-merge).
- **Vercel AI SDK 7**: `streamText` → `toUIMessageStream` → `useChat`, the `LanguageModelV4` middleware API, and built-in OpenTelemetry via `@ai-sdk/otel`.
- **Streamdown**: a markdown renderer built for _streaming_ AI output, which copes with half-finished bold and lists mid-stream.
- **Supabase**: RLS policies, `security definer` triggers, PostGIS `geography` columns, generated TypeScript types, and the Management API for running migrations without the database password.
- **Biome 2**: one fast tool for linting and formatting, replacing ESLint + Prettier.
- **Playwright**: tests the real app on desktop and mobile viewports, including a live AI reply.
- **Langfuse v6 + OpenTelemetry**: every AI call traced, including which fallback model answered.

**Surprises / lessons**

- Free AI providers can fail _after_ the stream opens. Fallback has to look inside the stream, not just catch the request ([decision 0002](docs/decisions/0002-ai-provider-fallback.md)).
- Bundlers can break libraries that load Web Workers by relative URL (MapLibre). Serve the worker as a static file ([decision 0003](docs/decisions/0003-maps-maplibre-openfreemap.md)).
- My own rate limiter blocked my end-to-end tests. Proof that it works, and a reason to have an explicit test-only switch.
- Free Supabase projects pause when idle, so a cron "heartbeat" keeps them alive.

## Going live (Dec 1, 2026)

- **Vercel deploys through the REST API**: created the project, linked the GitHub repo and triggered a production deploy with `curl`, after the CLI choked on a custom SSH remote.
- **Environment variables, Config vs Sensitive**: sensitive values can never be read back, even in the dashboard.
- **Regions matter**: pinned functions to Singapore (`vercel.json`) so the server sits next to the database.
- **Publishing a Google OAuth app**: needs a public home page and privacy policy; basic scopes and no logo means no verification review.
- **Observability lag**: production traces reach Langfuse 30–60 seconds after the request.

## Next to learn (Phase 1)

- **AI tool calling + structured output** (Zod schemas) so the model returns an itinerary object, not prose.
- **OpenStreetMap data**: Overpass API (places), Photon/Nominatim (search), OpenRouteService (routes).
- **promptfoo** for evals: does the itinerary fit the budget, are places real, are routes sensible?
- **PostGIS queries** (`ST_DWithin`, `ST_MakeLine`) to show routes and nearby places.
