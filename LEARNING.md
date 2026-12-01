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

## Phase 2 · Planning together (Dec 1, 2026)

**New tools & techniques**

- **Multi-tenant Row Level Security:** role-based policies, `SECURITY DEFINER` helper functions to avoid recursive policies, invite tokens, and a reusable SQL security test (owner / friend / stranger, rolled back).
- **Supabase Realtime:** Postgres changes (with `REPLICA IDENTITY FULL` for deletes), **presence**, and **private channels** secured by RLS on `realtime.messages`.
- **Optimistic UI** for votes.
- **AI vision + structured output** (`Output.object`) for receipts, plus **evals with adversarial fixtures** (subtotal vs total vs cash tendered, tips).
- **Money:** ECB rates via Frankfurter, storing the original and converted amounts, cent-exact splitting, and a greedy minimal-transfer settle-up.
- **Reading production logs** (`vercel logs`) to diagnose a real user-reported timeout.

**Surprises / lessons**

- **A real user found what tests didn't:** an 8-day trip exceeded the 60 s serverless limit, and a cut-off stream sends no error, so the UI spun forever. Every slow step needs a _time budget_ and a _fallback_, and the UI must notice a stream that just stops.
- **"Nearby" depends on the trip.** A fixed 80 km check broke multi-city trips; searching near the AI's own estimate fixed it.
- **Dates are off-by-one traps:** "12–19 May" is 8 days.
- **Test what you can't sign in to:** a test-only preview route made the shared-trip UI testable without real accounts.

## Phase 3 · Reality-checked plans (Dec 1, 2026)

**New tools & techniques**

- **Routing engines (OSRM):** multi-waypoint routes, walking vs driving profiles, and why a "snapped" point or a same-name place can produce absurd times.
- **OpenStreetMap opening hours:** the `opening_hours` spec and parser (weekdays, breaks, "PH off", "18:00+"); fetching tags for 50 places in one Nominatim lookup.
- **Open-Meteo** forecast vs climate (3-year same-date averages) and **Nager.Date** holidays, plus knowing where the coverage stops.
- **Constraint checking** with severities, **time budgets** for every external call, and graceful degradation (tested with every service down).
- **Agent design:** don't make the model do arithmetic (deterministic reflow); feed tool results back as _facts_ when asking it to fix.
- **Evals that measure improvement** (before vs after a fix loop), with debug output that explains _why_ a case failed.

**Surprises / lessons**

- **The eval found bugs the tests couldn't:** a café matched 17 km away, day trips costed as taxis, the AI making a closing-time problem worse.
- **"Tell the model the rule" isn't enough.** Even with the closing time in the prompt it scheduled after closing. Move deterministic work into code.
- **Free infrastructure varies:** every public Overpass server was unreachable from here, while Nominatim had the same data. Always have a plan B.
- **Coverage is honest data too:** "hours known for 6 of 15 stops" is more trustworthy than pretending.

## Next to learn (Phase 4 · fair group planning)

- **Preference modelling:** a short taste quiz → weights per traveller.
- **Multi-objective planning / fairness:** balancing several people's wants; a fairness score.
- **LLM-as-judge evals** for "is this fair to everyone?".
- **Versioned itineraries / suggestions** so editors can propose changes without overwriting.
- **An opening-hours tool the AI can call** while planning (follow-up from Phase 3).
