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

## Phase 1 · AI trip planning (Dec 1, 2026)

**New tools & techniques**

- **Tool calling / structured output (AI SDK 7):** `tool({ inputSchema, execute, toModelOutput })`, `stopWhen: isStepCount(n)` for a small agent loop, typed tool parts in `useChat` (`InferUITools`), and `repairToolCall` to fix near-miss calls.
- **Geocoding with OpenStreetMap:** Photon and Nominatim, their usage policies, and how to be a good citizen (User-Agent, 1 req/s queue, caching).
- **Resilience patterns:** provider fallback chain, circuit breaker, "never cache errors", cache-key versioning.
- **MapLibre GeoJSON layers + HTML markers**, fitting bounds with overlay padding, redrawing custom layers after a basemap swap.
- **Postgres functions as an API:** `SECURITY INVOKER` RPCs, JSON in/out, PostGIS `ST_MakePoint` / `ST_X` / `ST_Y`, transactions.
- **Testing RLS in SQL:** `set local role authenticated` + `request.jwt.claims` inside a rolled-back transaction.
- **Next.js 16 Server Actions** + Cache Components rules (runtime data must sit inside `<Suspense>`).
- **promptfoo evals:** custom provider wrapping the real pipeline, JavaScript assertions with named metrics.

**Surprises / lessons**

- **Evals find bugs tests can't.** The code was "correct", but the AI saved a $1,500 budget as 1,500 JPY and planned a weekend as 3 days.
- **Row Level Security doesn't grant access.** Tables created via the admin API had _no_ grants for signed-in users; saving would have failed in production. A 10-line SQL test caught it.
- **Free public APIs will block you** if you test with parallel bursts. Design for it from the start.
- **Don't cache failures.** An early version stored "not found" for 30 days whenever the geocoder was rate-limited.
- **"Works locally" isn't "works live".** A stale Vercel build cache shipped old CSS. Now a smoke test checks the deployed site after every deploy.
- **Show the user less, not more.** The model gets a one-line summary of its own tool result; the UI gets the full data.

## Next to learn (Phase 2)

- **Realtime collaboration:** Yjs (CRDTs) or Supabase Realtime for planning together; presence ("who's here").
- **Vision models:** receipt scanning with Gemini's image input + structured output.
- **Money maths:** currency conversion (Frankfurter API), splitting costs fairly.
- **LLM-as-judge evals** for subjective quality ("would a local recommend this?").
- **Routing:** real walking/transit routes between stops (OpenRouteService / Valhalla).
