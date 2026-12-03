# Travel Companion: the complete project guide

This guide explains **everything that has been built so far**: what the app does, every tool used and why, how the pieces talk to each other, where each thing lives in the code, and which engineering skills each part shows. You can read it without opening the code.

> **Where things stand:** Phases 0–2 (foundations, AI planning on the map, planning together) Phase 3 (reality-checked plans: opening hours, travel time, holidays and weather, with one-tap fixes) Phase 4 (fair group planning: a taste quiz, per-person fairness scores, AI re-plans the owner approves) and **Phase 5 (the live trip companion: a "Today" tab that knows what's next, one-tap fixes for running late / rain / hunger using real open places, calendar and Google Maps export, spending vs plan, and offline mode)** and **Phase 6 (memory & after the trip: plans personalised by your travel style, search your trips by meaning, an AI travel journal with photos, and public trip pages anyone can copy)** are complete and **live at <https://trip-companion-ai.vercel.app>**. All six roadmap phases are done; next are the follow-ups listed in the roadmap. See the [roadmap](ROADMAP.md).
> Private account details and keys are **not** in this guide or anywhere in git. They're in the local `.env` file, which is gitignored and only on your computer.

---

## Contents

1. [The idea, and what works today](#1-the-idea-and-what-works-today)
2. [The big picture (stack diagram)](#2-the-big-picture)
3. [What happens when someone asks for a trip](#3-what-happens-when-someone-asks-for-a-trip)
4. [What happens when someone signs in](#4-what-happens-when-someone-signs-in)
5. [Every tool in the stack, in plain words](#5-every-tool-in-the-stack-in-plain-words)
6. [How each feature was built](#6-how-each-feature-was-built)
7. [Tour of the code: what every file does](#7-tour-of-the-code)
8. [Quality: tests, checks and automation](#8-quality-tests-checks-and-automation)
9. [Outside services and accounts](#9-outside-services-and-accounts)
10. [Skills this project demonstrates](#10-skills-this-project-demonstrates)
11. [How to run, change and deploy it](#11-how-to-run-change-and-deploy-it)
12. [Problems we hit and how they were solved](#12-problems-we-hit-and-how-they-were-solved)
13. [Glossary](#13-glossary)

---

## 1. The idea, and what works today

**The idea.** An AI travel companion that follows a trip from start to finish: it **plans** the trip with you (and your friends), **guides** you while you travel, and turns the trip into a **memory** afterwards. Everything runs on free tiers and open-source software, so it costs nothing to run.

**The phases**

| Phase                       | What people get                                                                                                | Status  |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- | ------- |
| 0 · Foundations             | Sign in, chat with an AI travel planner, interactive map, dark mode, installable app, plus all the "plumbing"  | ✅ Done |
| 1 · Plan                    | The AI builds a real day-by-day itinerary and draws it on the map; edit it by chatting; save it                | ✅ Done |
| 2 · Together & budget       | Invite friends, vote on places live, shared expenses in any currency, receipt scanning, settle up              | ✅ Done |
| 3 · Reality-checked plans   | A **trip health check** on every plan: opening hours, real travel times, holidays, weather, with one-tap fixes | ✅ Done |
| 4 · Fair group planning     | Taste quiz per traveller → one plan that's fair to everyone; votes re-shape the plan; budget per person        | Next    |
| 5 · Live trip companion     | Running late / raining / hungry now re-plans the day; works offline; calendar & Maps export; spending vs plan  | Planned |
| 6 · Memory & after the trip | Learns your travel style; auto travel journal; shareable trip pages; copy others' itineraries                  | Planned |

**What a visitor can do today**

- Open the **planner** (`/plan`) and type something like _"3 days in Kyoto for gardens and street food, budget 40000 JPY"_. In 5–30 seconds the AI:
  - builds a **day-by-day itinerary**: real places, times, durations, cost estimates and tips,
  - **draws it on the map**: numbered stops, a coloured dashed route for each day,
  - shows a **day list** next to the map with **day tabs** (All · Day 1 · Day 2…). Clicking a stop flies the map there.
- **Change it by chatting:** _"make day 2 more relaxed"_ or _"swap the museum for a market"_. The AI re-plans and the map updates.
- **Sign in** (Google or email link) and press **Save trip**. Saved trips live under **My trips** (`/trips`), each with its own map page (`/trips/<id>`), and can be deleted.
- **Plan together (Phase 2)** on a saved trip page, with three tabs:
  - **Plan:** 👍 / 👎 on every stop; everyone's votes appear **instantly** on everyone's screen.
  - **Money:** add shared expenses in **any currency** (converted to the trip's currency with today's European Central Bank rate), or **snap a receipt** and the AI fills in the form. **Settle up** shows the fewest payments to even everyone out.
  - **People:** who's on the trip and **who's online right now**; the owner creates an **invite link** (valid 14 days); members can leave, the owner can remove people.
- Friends open the invite link → see the trip name and who invited them → sign in → **Join trip**. Shared trips appear in their **My trips** marked "shared with you".
- **Trip check (Phase 3)** on every plan, automatically: each day shows its **date, weather** (forecast or typical for the season) and **✅ looks good / ⚠ problems**; each stop shows its **real opening hours that day**; between stops you see the **travel time** (walk or taxi/transit). Problems are spelled out (_"National Palace Museum is closed on Mondays"_, _"Musée d'Orsay closes before your 3h visit ends"_), and **Fix this day** asks the AI to repair just that day using those facts.
- The AI picks the places; **code makes the times add up**: if a stop can't be reached in time, its start is moved later automatically ("2 times adjusted for travel").
- Everything works in **light/dark mode** and on **phones** (the plan collapses so the map stays usable), and the site can be **installed** like an app.

**Behind the scenes**

- The AI fills in a strict **itinerary form** (a "tool call"), and every place is then **looked up on OpenStreetMap** to get its real position. If a place can't be verified, the AI's own estimate is shown and marked "approximate".
- A database locked down so each person only ever sees their own trips; message limits; backup AI models; error tracking, AI tracing and analytics.
- Members are enforced **in the database**: Row Level Security on every table, private Realtime channels only members can join, and a **14-check security test** (owner / friend / stranger).
- Long trips stay fast: place lookups have a **20-second budget**, and a reply that gets cut off shows **Try again** instead of spinning.
- **49 unit tests, 21 browser tests, 13 AI-quality evals** (6 planner, 3 receipt, 4 reality-check: days passing went **67% → 83%** after one Fix) (see [EVALS.md](EVALS.md)).

---

## 2. The big picture

```mermaid
flowchart TB
  subgraph Browser["User's browser / phone"]
    UI["Next.js pages (React)<br/>chat panel + map"]
    ML["MapLibre map renderer"]
    PH["PostHog snippet<br/>(analytics)"]
    SEb["Sentry snippet<br/>(errors)"]
  end

  subgraph Server["Next.js server (Vercel, once deployed)"]
    PX["proxy.ts<br/>refreshes sign-in cookie"]
    API["/api/chat<br/>AI endpoint"]
    AUTH["/auth/callback, /auth/signout"]
    RL["Rate limiter"]
    FB["AI model chain<br/>with fallback"]
    TOOL["planItinerary tool<br/>(+ repair)"]
    GEO["Geocoder chain<br/>+ 30-day cache"]
    ACT["Server Actions<br/>save trip, invites,<br/>expenses (+ FX)"]
    RCP["/api/receipt<br/>photo → expense"]
    OT["OpenTelemetry<br/>tracing"]
  end

  subgraph Free["Free external services"]
    OFM[("OpenFreeMap<br/>map tiles")]
    SB[("Supabase<br/>Postgres + Auth")]
    UP[("Upstash Redis<br/>counters")]
    GEM["Google Gemini<br/>(main AI)"]
    OR["OpenRouter<br/>(backup AI)"]
    LF["Langfuse<br/>(AI traces)"]
    SEN["Sentry"]
    POS["PostHog"]
    GG["Google OAuth"]
    PHO["Photon<br/>(OSM geocoder)"]
    NOM["Nominatim<br/>(OSM geocoder)"]
    FX["Frankfurter<br/>(ECB exchange rates)"]
    RT["Supabase Realtime<br/>(live votes, expenses,<br/>presence)"]
  end

  ML -->|vector tiles| OFM
  UI -->|chat messages| API
  API --> RL --> UP
  API --> FB
  FB -->|1st choice| GEM
  FB -.->|if busy| OR
  FB -->|AI calls the tool| TOOL --> GEO
  GEO -->|1st| PHO
  GEO -.->|fallback, 1 req/s| NOM
  GEO -->|cache| UP
  UI -->|Save trip, invite, add expense| ACT -->|RPC + RLS| SB
  ACT -->|convert currency| FX
  UI -->|receipt photo| RCP -->|vision| GEM
  SB -->|changes| RT -->|live updates| UI
  API --> OT --> LF
  UI -->|sign in| SB
  SB --> GG
  AUTH --> SB
  PX --> SB
  PH --> POS
  SEb --> SEN
  API -->|server errors| SEN
```

**How to read it:** the **browser** shows the pages and draws the map. The **Next.js server** does anything that needs a secret key (calling the AI, checking limits). The **external services** each do one job, all on free plans.

**One codebase, two halves.** Next.js lets the same project hold both the web pages (the "frontend") and the server code (the "backend", e.g. `/api/chat`). When deployed to Vercel, the pages are served from a global CDN and the server parts run as small on-demand functions ("serverless").

---

## 3. What happens when someone asks for a trip

```mermaid
sequenceDiagram
  autonumber
  participant U as User (browser)
  participant P as Planner (React)
  participant A as /api/chat (server)
  participant R as Upstash (limits + cache)
  participant M as Model chain (Gemini → OpenRouter)
  participant T as planItinerary tool
  participant G as Geocoders (Photon → Nominatim)
  participant L as Langfuse

  U->>P: "3 days in Kyoto, gardens + street food, 40000 JPY"
  P->>A: POST the conversation (useChat hook)
  A->>A: validate (Zod), identify user (cookie)
  A->>R: count this message (per user / guest IP / global)
  alt over the limit
    A-->>P: 429 "Sign in to keep chatting…"
  else allowed
    A->>M: streamText(system prompt, messages, tools)
    M-->>A: tool call: planItinerary({ title, days: [ { places: [...] } ] })
    opt the AI made a small formatting mistake
      A->>A: repairToolCall fixes it (no extra AI call)
    end
    A->>T: run the tool
    T->>R: cached location for each place?
    T->>G: look up the rest (2 at a time)
    G-->>T: coordinates (or not found → use AI's estimate if nearby)
    T-->>P: full itinerary with coordinates → map + day list update
    T-->>M: short summary only ("12/12 places found, ≈¥10,500 of ¥40,000")
    M-->>A: 2–4 sentence reply
    A-->>P: reply streams in
    A->>L: trace every step (prompt, tool call, tokens, timing, model used)
  end
```

Key points:

- **Tool calling** is how an AI takes an _action_ instead of just writing text. We give the model a tool called `planItinerary` with a strict **schema** (a form with required fields: places, times, costs…). The model fills in the form; our code does the rest.
- **The user and the model see different things.** The browser gets the full itinerary for the map. The model only gets a short summary back, which saves tokens and stops it pasting the whole plan into the chat.
- **Streaming** means the chat updates live ("Planning your days…" → "Finding every place on the map…" → itinerary card → reply).
- **The system prompt** (`src/lib/ai/prompt.ts`) sets the rules: plan as soon as the destination is known, real place names, 3–6 stops a day, convert budgets to the local currency, "a weekend = 2 days", short replies, never state prices as facts.
- **Nothing secret reaches the browser.** AI keys live only on the server.

---

## 4. What happens when someone signs in

```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant L as /login page
  participant S as Supabase Auth
  participant G as Google
  participant CB as /auth/callback
  participant DB as Postgres

  U->>L: clicks "Continue with Google"
  L->>S: start Google sign-in
  S->>G: redirect to Google's consent screen
  G-->>S: user approves → Google sends a code
  S-->>CB: redirect back with a one-time code
  CB->>S: exchange code for a session
  S-->>CB: session (stored in a secure cookie)
  S->>DB: first time? trigger creates a "profiles" row
  CB-->>U: redirect to /plan, now signed in
```

- **Email link** sign-in is the same, except Supabase emails a link instead of going to Google.
- **`proxy.ts`** runs before each page load and quietly refreshes the session cookie, so people stay signed in.
- **Google sign-in is published ("In production")**, so anyone with a Google account can sign in. Google requires a public home page and privacy policy for this; ours are `/` and [`/privacy`](https://trip-companion-ai.vercel.app/privacy). Because the app only asks for basic scopes (name, email, photo) and has no logo, Google doesn't need to review it. _Adding a logo would trigger Google's verification review._

---

## 5. Every tool in the stack, in plain words

### The app itself

| Tool                           | What it is                                                              | Why we use it                                                                                                                         | Where                            |
| ------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| **Next.js 16**                 | A React framework for building websites with both pages and server code | One project for frontend and backend; fast pages; built-in routing. v16 adds `proxy.ts` and _Cache Components_ (Partial Prerendering) | whole `src/app/`                 |
| **React 19**                   | The library for building interactive UI out of components               | Industry standard                                                                                                                     | every `.tsx` file                |
| **TypeScript**                 | JavaScript with types, which catches mistakes before running            | Safer code, better editor help                                                                                                        | everywhere                       |
| **Tailwind CSS v4**            | Styling with small utility classes (`flex`, `p-4`)                      | Fast to build consistent designs; v4 config lives in CSS                                                                              | `globals.css`, class names       |
| **shadcn/ui** (on **Base UI**) | Copy-in, editable UI components (buttons, inputs)                       | Good-looking, accessible components we own and can change                                                                             | `src/components/ui/`             |
| **cn**                         | Merges Tailwind class names correctly                                   | New compiled replacement for clsx + tailwind-merge                                                                                    | `src/lib/utils.ts`               |
| **next-themes**                | Light/dark mode switching                                               | Follows the device setting, no flash on load                                                                                          | `layout.tsx`, `theme-toggle.tsx` |
| **lucide-react**               | Icon set                                                                | Clean, consistent icons                                                                                                               | header, buttons                  |
| **sonner**                     | Pop-up notifications ("toasts")                                         | Friendly error messages                                                                                                               | chat, login                      |
| **Streamdown**                 | Turns AI markdown into formatted text, built for streaming              | Handles half-finished `**bold**` while the AI is still typing                                                                         | `chat-panel.tsx`                 |

### Maps

| Tool                                | What it is                                                                    | Why                                                              | Where                         |
| ----------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------- |
| **MapLibre GL JS 6**                | Open-source map renderer (draws maps with the GPU)                            | Free; same power as Mapbox/Google without the bill               | `trip-map.tsx`                |
| **OpenFreeMap**                     | Free hosted map tiles from OpenStreetMap data                                 | No API key, no usage limits                                      | style URLs in `trip-map.tsx`  |
| **Photon**                          | Free search engine over OpenStreetMap (place name → coordinates)              | Fast, no key; first choice for geocoding                         | `src/lib/geo/geocode.ts`      |
| **Nominatim**                       | OpenStreetMap's official geocoder                                             | Backup when Photon is busy; we respect its 1 request/second rule | `src/lib/geo/geocode.ts`      |
| **GeoJSON**                         | Standard format for map shapes (points, lines)                                | Draws each day's route line on the map                           | `trip-map.tsx`                |
| **Frankfurter**                     | Free API for European Central Bank exchange rates                             | Converts expenses into the trip currency; no key                 | `src/lib/money/fx.ts`         |
| **OSRM** (routing.openstreetmap.de) | Open-source routing engine over OpenStreetMap                                 | Real walking/driving times between stops; no key                 | `src/lib/reality/travel.ts`   |
| **opening_hours** (npm)             | Parser for OpenStreetMap's opening-hours syntax ("Tu-Su 09:00-17:00; PH off") | Knows if a place is open at a given date and time                | `src/lib/reality/hours.ts`    |
| **Open-Meteo**                      | Free weather forecast + historical archive                                    | Forecast for near dates, typical weather for far ones            | `src/lib/reality/weather.ts`  |
| **Nager.Date**                      | Free public-holiday API                                                       | Holiday warnings (covers ~100 countries, not TW/MY/TH)           | `src/lib/reality/holidays.ts` |

### AI

| Tool                                  | What it is                                                                                        | Why                                                                                               | Where                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **Vercel AI SDK 7**                   | A TypeScript library to talk to any AI model, stream answers and build chat UIs                   | One API for many providers; `useChat` hook; middleware; telemetry                                 | `api/chat/route.ts`, `chat-panel.tsx`                |
| **Google Gemini** (free tier)         | Google's AI models                                                                                | Good quality and free; `gemini-3.5-flash-lite` first                                              | `src/lib/ai/models.ts`                               |
| **OpenRouter** (free models)          | One API that reaches many AI models; `openrouter/free` routes to whatever free model is available | Backup when Gemini is busy. Key has a $0 limit so it can't cost anything                          | `models.ts`                                          |
| **Custom fallback middleware**        | Our own code that switches model if one fails                                                     | Free models get overloaded often                                                                  | `models.ts` → `fallbackMiddleware`, `startedStream`  |
| **Tool calling + structured output**  | The AI fills in a strict form (Zod schema) instead of free text                                   | Turns the AI's ideas into data the app can draw, save and check                                   | `src/lib/ai/tools.ts`, `src/lib/itinerary/schema.ts` |
| **Tool-call repair**                  | Our code that fixes small formatting mistakes in the AI's form                                    | Free models sometimes miss a field or mangle a key; repairing is faster and cheaper than retrying | `src/lib/ai/repair.ts`                               |
| **promptfoo**                         | Open-source tool for testing AI output quality ("evals")                                          | Proves the itineraries are actually good, and catches regressions when the prompt changes         | `evals/`, [EVALS.md](EVALS.md)                       |
| **Gemini vision + structured output** | The AI reads a photo and returns a filled-in form                                                 | Receipt → expense in ~2 s                                                                         | `src/lib/ai/receipt.ts`, `/api/receipt`              |

### Data, sign-in and protection

| Tool                                              | What it is                                                                        | Why                                                              | Where                                           |
| ------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------- |
| **Supabase**                                      | Hosted Postgres database + sign-in + file storage + realtime                      | Generous free tier, real SQL, built-in auth                      | `src/lib/supabase/`, `supabase/migrations/`     |
| **PostgreSQL + PostGIS**                          | The database, plus its geography extension                                        | Store places as real coordinates; distance queries later         | migration file                                  |
| **Row Level Security (RLS)**                      | Database rules saying who can see which rows                                      | Security enforced by the database itself, not just app code      | migration file                                  |
| **Upstash Redis**                                 | A hosted, serverless key-value store                                              | Fast counters for rate limiting, free tier                       | `src/lib/ratelimit.ts`                          |
| **Zod**                                           | Checks that incoming data has the right shape                                     | Rejects bad requests early; also defines the AI's itinerary form | `api/chat/route.ts`, `itinerary/schema.ts`      |
| **Postgres functions (RPC)**                      | SQL functions callable from the app                                               | Save a whole trip in one atomic call; load it back as JSON       | `supabase/migrations/…_save_and_load_trips.sql` |
| **Server Actions**                                | Server code that a button can call directly (Next.js)                             | "Save trip" / "Delete" without writing an API route              | `src/app/trips/actions.ts`                      |
| **Supabase Realtime**                             | Pushes database changes and "who's online" (presence) to browsers over WebSockets | Votes and expenses appear instantly for everyone                 | `trip-view.tsx`                                 |
| **Private channels + RLS on `realtime.messages`** | Only trip members can join a trip's live channel                                  | Live data stays as private as the database                       | `…_collaboration.sql`                           |

### Monitoring ("observability")

| Tool                                               | What it shows                                                     | Where                                             |
| -------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------- |
| **Langfuse**                                       | Every AI call: prompt, answer, tokens, time, which model answered | `src/lib/tracing.ts`, `instrumentation.ts`        |
| **OpenTelemetry** (`@vercel/otel`, `@ai-sdk/otel`) | The open standard used to send those traces                       | `instrumentation.ts`                              |
| **Sentry**                                         | Crashes and errors, in both browser and server                    | `instrumentation.ts`, `instrumentation-client.ts` |
| **PostHog**                                        | Visits, sign-ups, usage: the numbers for your resume              | `instrumentation-client.ts`                       |

### Quality and tooling

| Tool               | What it does                                                                | Where                                       |
| ------------------ | --------------------------------------------------------------------------- | ------------------------------------------- |
| **pnpm**           | Installs packages (faster, stricter npm)                                    | `package.json`, `pnpm-lock.yaml`            |
| **Biome 2**        | Linting (finds problems) and formatting (consistent style) in one fast tool | `biome.json`                                |
| **Vitest**         | Unit tests (small, fast tests of single functions)                          | `src/**/*.test.ts` (22 tests)               |
| **Playwright**     | End-to-end tests: drives a real browser through the app                     | `e2e/smoke.spec.ts`, `playwright.config.ts` |
| **GitHub Actions** | Runs checks automatically on GitHub                                         | `.github/workflows/`                        |
| **Dependabot**     | Opens pull requests to keep packages up to date                             | `.github/dependabot.yml`                    |
| **Supabase CLI**   | Applies database changes and generates types                                | `pnpm db:push`, `pnpm db:types`             |
| **promptfoo**      | AI-quality evals: scores real itineraries on 7 checks                       | `pnpm eval`, `evals/promptfooconfig.yaml`   |

---

## 6. How each feature was built

### 6.1 Pages and layout

- **Routing by folders:** `src/app/page.tsx` is `/`, `src/app/plan/page.tsx` is `/plan`, `src/app/login/page.tsx` is `/login`. That's how Next.js "App Router" works.
- **`layout.tsx`** wraps every page: loads fonts, the map's CSS, the theme provider and the toast area.
- **Partial Prerendering:** pages are mostly pre-built static HTML, so they load instantly. Only the small "who's signed in" part of the header (`UserMenu`) is filled in per-request, inside a `<Suspense>` boundary. The build output marks these pages with ◐.
- **Responsive design:** on wide screens the planner is two columns (chat | map). On phones it's stacked (chat on top, map below), set with Tailwind grid classes in `plan/page.tsx`.
- **Installable app (PWA basics):** `manifest.ts` + `icon.svg` let phones "Add to Home Screen" and open it full-screen. (Full offline mode comes in Phase 4.)

### 6.2 The chat

- **Frontend** (`chat-panel.tsx`): the AI SDK's `useChat` hook keeps the list of messages, sends new ones to `/api/chat`, and updates the screen as words stream in. It also handles the suggestion buttons, Enter-to-send, the stop button, auto-scroll and error toasts. AI replies are rendered with Streamdown so markdown looks right.
- **Backend** (`api/chat/route.ts`), in order:
  1. Validate the body with Zod (1–40 messages).
  2. Find the user from the session cookie (if signed in).
  3. Check rate limits; if over, return HTTP 429 with a human message.
  4. Call `streamText` with the system prompt, the messages and the model chain (max 1,500 output tokens).
  5. Stream the answer back. If _every_ model fails, send "Our free AI models are busy right now…" instead of a cryptic error.
  6. After responding, flush tracing data to Langfuse (`after()`).

### 6.3 Never-down AI: the model chain and fallback

- The chain is a simple list: `google:gemini-3.5-flash-lite, google:gemini-3.1-flash-lite, openrouter:openrouter/free`. It can be changed with the `AI_MODELS` environment variable, no code change needed.
- `fallbackMiddleware` wraps the first model. If a model **rejects the request** (quota, outage), it tries the next.
- The tricky case found in testing: Gemini sometimes **accepts the request and then fails** as its first streamed event ("high demand"). `startedStream()` holds back the first chunks until real words arrive. If an error comes first, it moves on to the next model. Once words are flowing it passes everything through untouched, so streaming stays instant.
- Seven unit tests cover these cases with fake model streams.

### 6.4 The map

- `trip-map.tsx` creates a MapLibre map centred on Singapore at world zoom, with zoom/rotate and "find my location" buttons.
- Light mode uses OpenFreeMap's **liberty** style; dark mode uses **dark**. The map waits until the theme is known, so it loads one style rather than two.
- MapLibre does its heavy work in a background **Web Worker**. Our bundler broke the worker's file path, so `scripts/copy-maplibre-worker.mjs` copies the worker into `public/maplibre/` after every install and the app points MapLibre at it.

### 6.5 Sign-in

- Browser side (`login-form.tsx`): Google button → `signInWithOAuth`; email form → `signInWithOtp` (magic link).
- Server side: `/auth/callback` swaps the one-time code for a session cookie, and `/auth/signout` clears it.
- `proxy.ts` (Next 16's new name for "middleware") refreshes the cookie on each request.
- `lib/supabase/server.ts` → `getCurrentUser()` reads the signed-in user safely (verifies the token's signature with `getClaims()`).
- Every Supabase feature switches **off cleanly** if its keys are missing, so the app also runs with zero setup.

### 6.6 The database

Defined in one SQL file, `supabase/migrations/20261130000000_init.sql`:

```mermaid
erDiagram
  auth_users ||--|| profiles : "trigger creates on sign-up"
  profiles ||--o{ trips : owns
  trips ||--o{ trip_days : has
  trip_days ||--o{ places : contains
  profiles {
    uuid id PK
    text display_name
    text avatar_url
    text home_currency
  }
  trips {
    uuid id PK
    uuid owner_id FK
    text title
    text destination
    date start_date
    date end_date
    numeric budget_amount
    jsonb preferences
  }
  trip_days {
    uuid id PK
    uuid trip_id FK
    int day_number
    date date
    text summary
  }
  places {
    uuid id PK
    uuid trip_day_id FK
    int position
    text name
    text category
    geography location
    time start_time
    int duration_minutes
    numeric est_cost
  }
```

- **PostGIS `geography`** stores each place as a real point on Earth, with a spatial index for "what's near me" queries later.
- **Row Level Security** policies: you can read/write a trip only if `owner_id` is you, and days/places only if they belong to your trip. Even a bug in our server code can't show someone else's trip.
- A **trigger** creates your profile automatically the first time you sign in (name and photo from Google).
- A tiny **`heartbeat`** table and function let a scheduled job "touch" the database so the free project doesn't pause.
- `database.types.ts` is **generated** from the live database, so the TypeScript code knows every column's type.
- These tables are **ready but not used by the UI yet**; Phase 1 saves itineraries into them.

### 6.7 Rate limiting (protecting the free quota)

| Who                   | Limit                             |
| --------------------- | --------------------------------- |
| Signed-in user        | 30 messages per hour              |
| Guest (by IP address) | 8 per hour, then "please sign in" |
| Everyone together     | 800 per day                       |

Counters live in Upstash Redis using a _sliding window_ algorithm. Without Upstash keys (local dev) limits are off. `RATE_LIMIT_DISABLED=1` is used only by automated tests.

### 6.8 Monitoring

- **`instrumentation.ts`** runs once when the server starts: it sets up OpenTelemetry, connects the AI SDK's telemetry to it, sends AI spans to Langfuse, and starts Sentry for server errors.
- **`instrumentation-client.ts`** runs once in the browser: it starts PostHog (analytics) and Sentry (browser errors).
- Each is skipped when its key is missing.

### 6.9 Look and feel

- Brand colour is a travel **teal**, set as CSS variables in `globals.css` (with separate light and dark values) and used by every component.
- Footer and map show the required OpenStreetMap/OpenFreeMap credits.

### 6.10 Phase 1 · The itinerary "form" (schema)

Everything in Phase 1 revolves around one data shape, defined with Zod in `src/lib/itinerary/schema.ts`:

```
Itinerary
├── title, destination, currency (e.g. JPY), budgetTotal (or null), tips[]
└── days[]  (1–10)
    ├── day, title ("Temples & tea in Higashiyama")
    └── places[] (1–8)
        ├── name, category (food / sight / nature / …), time "09:30", durationMinutes, estCost, note
        ├── approxLat / approxLng   ← the AI's own estimate of where it is
        └── coords [lng, lat] + coordsSource ("osm" verified / "ai" approximate / null)   ← added by our server
```

The same shape is used **everywhere**: it's the AI's tool form, what the map draws, what the day list shows, what gets saved to the database, and what the evals score. One definition means these can't drift apart, and TypeScript types are generated from it automatically.

### 6.11 Phase 1 · How the AI "draws" a trip (tool calling)

- `src/lib/ai/tools.ts` defines **`planItinerary`**: description + input schema (the form above) + an `execute` function.
- In `/api/chat`, `streamText` is given `tools` and `stopWhen: isStepCount(4)`: the model may call the tool, read its result, and then write a reply. That makes it a small **agent loop**.
- When the model calls the tool, `execute` runs on our server. It looks up every place (next section) and returns the full itinerary.
- **`toModelOutput`** controls what the _model_ sees: a one-paragraph summary instead of the full plan. That keeps the conversation short (cheaper, faster) and tells the model which places couldn't be verified, so it can fix them.
- **Editing by chat** works because the previous tool call stays in the conversation history. When you say "make day 2 more relaxed", the model sees its last plan and calls the tool again with the complete updated version.
- **Repairing mistakes** (`src/lib/ai/repair.ts`): free models sometimes send a near-miss, such as a missing `title` or a key typed as `-destination`. The AI SDK's `repairToolCall` hook lets our code fix these deterministically (strip junk from keys, fill defaults, normalise "9:00" → "09:00", trim overlong text) _before_ the call fails. Only if the fixed version still doesn't fit the schema does the model retry. The chat shows "Tidying up the plan…" rather than an error.

### 6.12 Phase 1 · Finding every place on the map (geocoding)

_Geocoding_ means turning a name ("Nishiki Market") into coordinates. The AI's guesses can be off by hundreds of metres, so we verify each place against OpenStreetMap:

```mermaid
flowchart LR
  A[Place name from the AI] --> C{In cache?<br/>Upstash, 30 days}
  C -- yes --> Z[Use it]
  C -- no --> P[Photon<br/>fast, free]
  P -- found within 80 km --> Z
  P -- error --> X[Skip Photon for 5 min<br/>circuit breaker] --> N
  P -- nothing --> N[Nominatim<br/>queued: 1 request/second]
  N -- found within 80 km --> Z
  N -- nothing --> V{Try simpler name?<br/>drop subtitle / generic word}
  V -- yes --> P
  V -- no --> AI{AI's estimate within<br/>80 km of destination?}
  AI -- yes --> AP[Show as approximate<br/>dashed marker]
  AI -- no --> NO[List it without a pin]
```

Rules that keep this reliable and polite:

- **Distance check:** a result more than 80 km from the destination is rejected, so "Central Station" for a Kyoto trip can't land in Sydney.
- **Only real answers are cached.** If a service errors, nothing is cached and we try again next time. (An early version cached errors as "not found"; a test caught it.)
- **Low concurrency:** 2 lookups at a time, and Nominatim requests are queued 1.1 s apart, as its usage policy requires.
- **Name variants:** "Cheong Fatt Tze - The Blue Mansion" → "Cheong Fatt Tze"; "Kebaya Dining Room" → "Kebaya". These are tried only if the full name finds nothing.

### 6.13 Phase 1 · Drawing it: map, routes and the day list

- `src/components/planner/planner.tsx` holds the shared state: the current itinerary, which day is selected, which stop is focused. It passes these to the chat, the map and the day list.
- **Map** (`trip-map.tsx`): numbered circular **markers** in each day's colour (dashed border = approximate location), and a dashed **route line** per day drawn as a GeoJSON layer. It zooms to fit the visible stops, leaving room for the panel. Selecting a stop flies there and opens a popup. Route lines are redrawn automatically when the light/dark basemap changes.
- **Day list** (`itinerary-panel.tsx`): title, estimated spend vs budget (amber if over), day tabs, each stop with time, category icon, duration, cost and tip. Click a stop to see it on the map. It collapses on phones.
- **Chat card:** each plan shows as a compact card ("3 days · 12 places · 12 on the map · ≈¥10,500 pp") with **Show on map**, so you can go back to an earlier version of the plan.
- The latest plan is kept in the browser's `sessionStorage`, so it survives a trip to the sign-in page.

### 6.14 Phase 1 · Saving and loading trips

- **Save trip** (signed in) calls a **Server Action** (`src/app/trips/actions.ts`). It re-validates the itinerary with Zod, then calls the Postgres function **`save_trip(itinerary)`**, which inserts the trip, its days and its places (with PostGIS points) in **one transaction**: all or nothing.
- **Load** uses **`get_trip(id)`**, which builds the itinerary JSON inside the database (converting PostGIS points back to `[lng, lat]`). One request per trip page.
- Both functions run as `SECURITY INVOKER`, so **Row Level Security still applies**: you can only save as yourself and only read your own trips. This was proven with a test inside a rolled-back transaction: the owner can load the trip, a second fake user gets nothing.
- That same test found a real bug: the tables had **no permissions granted** to signed-in users at all (RLS only _narrows_ access, it doesn't grant it). Migration `…_table_grants.sql` fixed it before any user hit it.
- Pages: **`/trips`** lists your trips, **`/trips/[id]`** shows one on the map with a **Delete** button. Both redirect to sign-in if you're signed out.

### 6.15 Phase 1 · Measuring quality (evals)

Unit tests check _code_; **evals check the AI's output**. `evals/promptfooconfig.yaml` runs 5 realistic requests (Tokyo with a USD budget, a Penang weekend with parents, Kyoto with a JPY budget, Singapore with kids, Paris on €300) through the **real** pipeline, and scores each on 7 checks: made a plan, right number of days, sensible pace, places verified on the map, times in order, within budget, right city. Plus latency under 60 s.

The first run scored **3/5** and found two real problems: a **$1,500 budget saved as 1,500 JPY**, and **"a weekend" planned as 3 days**. After prompt and lookup fixes, **5/5**. Full write-up: [EVALS.md](EVALS.md).

### 6.16 Phase 2 · Trips with friends: members, invites and who can see what

New tables (migration `…_collaboration.sql`):

```mermaid
erDiagram
  trips ||--o{ trip_members : has
  profiles ||--o{ trip_members : "is"
  trips ||--o{ trip_invites : "owner creates"
  places ||--o{ place_votes : receives
  trips ||--o{ expenses : has
  trip_members { uuid trip_id; uuid user_id; text role "owner | editor" }
  trip_invites { uuid token "the secret in the link"; timestamptz expires_at; boolean revoked }
  place_votes { uuid place_id; uuid user_id; smallint value "+1 / -1" }
  expenses { text description; numeric amount; text currency; numeric amount_trip; uuid paid_by; uuid_array split_between }
```

How an invite works:

```mermaid
sequenceDiagram
  participant O as Owner
  participant DB as Postgres (RLS)
  participant F as Friend
  O->>DB: insert trip_invites (only the owner is allowed)
  DB-->>O: token → link /join/<token>
  O-->>F: shares the link (WhatsApp, email…)
  F->>DB: invite_preview(token): title, destination, inviter only
  F->>F: signs in (returns to the link afterwards)
  F->>DB: join_trip(token): checks not expired/revoked, adds F as editor
  DB-->>F: trip id → /trips/<id>
```

**The rules, enforced by the database itself:**

|                                                  | Stranger | Member (editor)         | Owner                |
| ------------------------------------------------ | -------- | ----------------------- | -------------------- |
| See the trip, people, votes, expenses            | ❌       | ✅                      | ✅                   |
| Vote (only as themselves)                        | ❌       | ✅                      | ✅                   |
| Add an expense (everyone in it must be a member) | ❌       | ✅                      | ✅                   |
| Delete an expense                                | ❌       | ones they added         | any                  |
| Change / delete the itinerary                    | ❌       | ❌                      | ✅                   |
| See or create invite links                       | ❌       | ❌                      | ✅                   |
| Remove people                                    | ❌       | only themselves (leave) | anyone but the owner |

- Policies use small `SECURITY DEFINER` helper functions (`is_trip_member`, `is_trip_owner`, `shares_a_trip_with`) so a policy on `trip_members` can check membership without looping back into itself.
- **Proof:** `supabase/tests/collaboration_rls.sql` creates an owner, a friend and a stranger inside a transaction, runs **14 checks** (join, read, vote, split, hijack attempts, removal, revoked link), and rolls everything back. All pass.
- The sign-in page accepts a `?next=` path so the friend lands back on the invite. It only allows same-site paths (`/…`, never `//evil.com` or `/\evil.com`) to prevent open redirects.

### 6.17 Phase 2 · Live updates (Supabase Realtime)

- The trip page opens one **private channel** `trip:<id>`. A policy on `realtime.messages` lets only trip members join it.
- On that channel it listens to **database changes** for `place_votes`, `expenses` and `trip_members` (Postgres logical replication; each event is still filtered by RLS), and uses **presence** to show who has the trip open ("3 here now", green dots).
- **Optimistic UI:** when you vote, the screen updates immediately and the database write happens in the background. Realtime then confirms it for everyone else.
- If the owner removes you, the members change event arrives and your page sends you back to My trips.

### 6.18 Phase 2 · Shared expenses, currencies and settling up

- **Adding an expense** (Server Action `addExpense`): validated with Zod, then converted into the trip's currency using **Frankfurter** (free European Central Bank rates, cached 6 h). Both the original amount (e.g. **$240**) and the converted amount (**¥38,314**) are stored, plus the rate used. Unsupported currencies get a clear message.
- **Balances** (`src/lib/money/settle.ts`): for each person, _what they paid − their share_. Shares are computed in **cents**, and the leftover cent of an uneven split goes to the first people, so totals always add up exactly.
- **Settle up:** repeatedly pair the person owed the most with the person who owes the most. This gives at most _(people − 1)_ payments. Covered by 6 unit tests (uneven splits, payer not in the split, netting both ways…).

### 6.19 Phase 2 · Receipt scanning (AI vision)

- **Scan a receipt** opens the phone camera. The photo is **shrunk in the browser** (max 1600 px JPEG), then sent to `/api/receipt` (signed-in users only, rate-limited, max 4 MB).
- `src/lib/ai/receipt.ts` sends the image to **Gemini** with a **structured output schema** (`merchant, total, currency, date, category, isReceipt`), so the answer is data, not prose. Only Google models are used here because they read images.
- The form is **filled in for you to check**; nothing is saved until you press Save. **The photo is not stored** anywhere.
- **Evals** (`evals/receipts.yaml`): 3 synthetic receipts, each with a trap: Kyoto ramen (subtotal ¥3,300 vs total ¥3,630 vs cash ¥5,000), Singapore seafood (service charge + GST on top), Paris café (€43 bill + €4 tip = €47 paid). **3/3 correct**, ~2–3 s each.

### 6.20 Making long and multi-city trips reliable

**Incident (1 Dec 2026):** a real request, _"taipei, 12 may-19may"_, never got an answer. The Vercel log showed **"Task timed out after 60 seconds"**: 8 days meant 40+ places to verify, on top of the AI's thinking time. The chat also kept spinning because a cut-off stream sends no error.

Fixes:

- **Time budget:** place lookups get at most **20 s** in total (`GEOCODE_BUDGET_MS`). Anything not verified in time uses the AI's estimate, marked approximate, and the unfinished lookup keeps running to fill the cache for next time. Concurrency 2 → 3. Function limit 60 s → 120 s.
- **Cut-off detection:** if the chat is idle but the last turn has no answer (or a plan that never finished), it shows _"That reply got cut off"_ with **Try again**. A browser test fakes a truncated stream to prove it.
- **Dates:** "12–19 May" is 8 days (both ends count). The prompt now says so, and caps plans at 10 days with an explanation.
- **Multi-city trips:** _"2 weeks in Japan, Tokyo Kyoto Osaka"_ got only 2/28 pins, because the safety check measured distance from the centre of _Japan_. Now each place is searched **near the AI's own estimate** (accepted within 30 km of it). The "plausible distance" widens automatically when a trip's stops are spread out, using the 80th percentile so one hallucinated place can't widen it. Result: **40/40 pins**.
- Result on the live site: Taipei 8 days in ~25 s with all 26 places on the map.

### 6.21 Testing screens that need sign-in

## Shared-trip screens need a signed-in member, and test accounts can't be created on the production login. So `/preview/trip` renders the real workspace with sample data (3 travellers, votes, expenses) and Realtime switched off. It **only exists when `ENABLE_PREVIEW_ROUTES=1`** (set by Playwright and the screenshot script) and returns 404 in production. Browser tests use it to check votes, settle-up, the expense form and the People tab on desktop and mobile.

### 6.22 Phase 3 · The trip check: is this plan actually doable?

![Trip check finding a problem](screenshots/trip-check-problem.png)

After every plan the browser calls **`/api/check`**, which runs `checkItinerary()` (`src/lib/reality/`). Four free data sources, fetched in parallel within a **12-second budget**, each cached, each optional:

```mermaid
flowchart LR
  P[Itinerary + real dates] --> C{checkItinerary}
  C -->|osm ids, 1 request| N[Nominatim lookup<br/>opening_hours tag] --> OH[opening_hours parser<br/>open at that date + time?]
  C -->|stops per day| R[OSRM routing<br/>walk + drive legs] --> T[travel time between stops]
  C -->|centre + dates| W[Open-Meteo<br/>forecast ≤15 days /<br/>3-year typical]
  C -->|country + years| H[Nager.Date<br/>public holidays]
  OH & T & W & H --> REP[Report: per stop + per day<br/>errors / warnings / tips]
```

| Check         | Source                                                                                                           | What counts as a problem                                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Opening hours | OpenStreetMap `opening_hours` (via one Nominatim lookup for all places), parsed with the `opening_hours` library | ❌ closed then (e.g. closed Mondays, or a holiday); ⚠ closes during the visit / opens after you arrive |
| Travel time   | OSRM walking + driving routes (routing.openstreetmap.de)                                                         | ⚠ you'd arrive >15 min late; ❌ >60 min late                                                           |
| Weather       | Open-Meteo forecast (≤15 days) or same dates over the last 3 years                                               | ⚠ outdoor stop with ≥60% forecast rain; ℹ "pack an umbrella" for typical rain                          |
| Holidays      | Nager.Date                                                                                                       | ℹ crowds; and the opening-hours parser knows "PH off"                                                  |

**Honesty rules:** if OpenStreetMap has no hours for a place, it says nothing rather than guessing ("Opening hours known for 6 of 15 stops"). Rides are labelled _estimated_ (no free transit router covers every city: city hops use driving time + 30% + 5 min, long day-trip legs assume a train at ~70 km/h + 25 min). If a service is down, its checks are simply skipped (unit-tested with every service "down").

### 6.23 Phase 3 · Dates, and "code does the arithmetic"

- Plans now have a real **`startDate`** and **`countryCode`**. The AI is told today's date, so "12–19 May" becomes the next 12 May. Trips save them in `start_date` / `end_date`.
- **Reflow** (`src/lib/reality/reflow.ts`): language models are unreliable at clock maths. In testing, told _"Nanzen-ji closes at 17:00"_, the AI moved it to 17:45. So after every plan, code walks each day and moves any stop that can't be reached in time (previous start + visit + real travel time) to the earliest realistic start, rounded to 5 minutes. It never moves anything earlier or reorders. This **eliminated every "you'd arrive late" problem** in the evals.

### 6.24 Phase 3 · "Fix this day"

![After Fix: Day 2 looks good](screenshots/trip-check-fixed.png)

- The button builds a request with the **problems and the facts**: each stop's real hours that day and each leg's travel time (`src/lib/reality/fix.ts`). It tells the AI to keep what works and leave other days alone.
- The AI re-plans, reflow fixes the timing, and the check runs again automatically.
- **Measured** (`pnpm eval:health`, 4 tricky trips: Taipei with a Monday, Paris starting on a Tuesday, Kyoto in the rainy season, Tokyo with day trips): **days passing 67% → 83%** after one Fix. See [EVALS.md](EVALS.md).
- What it still gets wrong: the AI doesn't _know_ which alternatives are open, so it can swap a closed museum for another closed one (Louvre → Orangerie, both closed Tuesdays). The next step is to let the AI query opening hours itself.

### 6.25 Phase 4 · The taste quiz

![Group tab: fairness per person and the quiz](screenshots/group-fairness.png)

On a shared trip, the new **Group** tab asks each traveller five quick things (about 30 seconds):

| Question        | Answers                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| Pace            | relaxed (~3 stops a day) · balanced (~4–5) · packed (~6)                                                         |
| Seven interests | food, culture & sights, nature, nightlife, shopping, activities, relaxing: each **not for me / fine / love it**  |
| Daily budget    | per person, in the trip's currency (optional)                                                                    |
| Dealbreakers    | tap presets (No hiking, Vegetarian, No seafood, No bars, Avoid lots of stairs, No early starts) or type your own |

Answers are stored per trip in `trip_preferences`. Only people on the trip can see them, and you can only change your own (Row Level Security). They arrive live for everyone over the same Realtime channel as votes.

### 6.26 Phase 4 · "How fair is this plan?" (scored by code)

`src/lib/group/fairness.ts` gives **each person a score out of 100** for the current plan:

| Part                     | Weight  | How                                                                                |
| ------------------------ | ------- | ---------------------------------------------------------------------------------- |
| Interests                | 40%     | average over stops: love it = 1, fine = ½, not for me = 0                          |
| Stops they love          | 30%     | about one per day is full marks                                                    |
| Pace                     | 15%     | stops per day vs. their pace                                                       |
| Budget                   | 15%     | daily spend on _essential_ stops vs. their daily budget (optional extras excluded) |
| Stops they voted against | −5 each | 👎 stops still in the plan                                                         |

The **group score is the lowest person's score**. This is called _max-min fairness_: a plan can't look fair by pleasing the majority and ignoring one friend. Each person's row also explains the score in words (e.g. "1 stop they love · over their budget · little nature"). The score is computed in code, not by the AI, so it's repeatable and testable.

### 6.27 Phase 4 · Re-plan for the group, and owner-approved suggestions

![Previewing a suggested plan before applying it](screenshots/group-preview.png)

```mermaid
sequenceDiagram
  participant M as Any member
  participant API as /api/replan
  participant AI as AI (planItinerary tool)
  participant DB as Supabase
  participant O as Trip owner
  M->>API: "Re-plan for the group" (+ optional request)
  API->>DB: plan, members, quiz answers, votes (as the member: RLS)
  API->>AI: everyone's tastes + votes + rules (dealbreakers, slowest pace, lowest budget)
  AI-->>API: new plan, verified on the map + timings fixed
  API->>DB: save as a suggestion with fairness before → after
  DB-->>O: appears live in the Group tab
  O->>O: Preview (map, trip check, fairness)
  O->>DB: Apply → apply_proposal(): replace plan in one transaction, keep votes
  DB-->>M: everyone's screen refreshes to the new plan
```

- **What the AI is told** (`src/lib/group/replan.ts`): each traveller's answers, the current plan with who voted 👍/👎 on each stop, and rules. It must never break a dealbreaker, keep 👍 stops, replace mostly-👎 stops, give everyone something they love on most days, plan for the slowest pace, and keep essential costs within the lowest budget (pricier extras are marked **optional extra**). It labels each stop **"for Mei"** etc. and writes a one-line **group note** ("Day 2 has Mei's night market and Arjun's museum").
- **Owner-approved edits:** anyone can ask for a re-plan, but it's saved as a **suggestion** (`trip_proposals`). Everyone can **preview** it, and the preview runs the trip check too. Only the owner can **apply** it. `apply_proposal()` checks ownership in the database, replaces all days and stops in one transaction, and **carries votes over** to stops that are still there.
- **Security test:** `supabase/tests/group_planning_rls.sql` checks that you can't answer for someone else, an editor can't apply (or mark "applied" by hand), strangers see nothing, votes survive, and the same suggestion can't be applied twice.
- **Code double-checks the AI** (`src/lib/group/run.ts`), the same lesson as Phase 3: after the AI answers, code marks the priciest stops as _optional extras_ until each day fits the lowest budget. If a stop the group voted out is still in the plan, code sends it back to the AI once with that feedback.
- **Measured** with `pnpm eval:group` (4 groups, real AI): **4/4 passed**; fairness **47 → 76** on average; dealbreaker breaks found by an AI judge **6 → 0**. See [EVALS.md](EVALS.md).

### 6.28 Phase 5 · Trip mode: the "Today" tab

![Trip mode: what's next, and Hungry now with real places open now](screenshots/trip-mode-hungry.png)

Every saved trip has a **Today** tab:

- **Which day is it?** Worked out from the trip's real dates. Before the trip, or without dates, it shows a preview, and you can tap another day.
- **Now / Next:** "Now: Nishiki Market until 13:30 · Next: 18:00 Pontocho Alley · starts in 5 h 20 min". If a stop's time has passed and you haven't ticked it off, it says how far behind you are.
- **Where am I?** Uses the phone's location, only when tapped, to show the distance and walking time to the next stop. **Directions** opens Google Maps from where you are. **Rest of day in Google Maps** opens the remaining stops as one route.
- **Tick stops off** as you go; this is remembered on your phone.

### 6.29 Phase 5 · "Something changed?" Running late, It's raining, Hungry now

![Running late: the rest of the day moves back](screenshots/trip-mode-late.png)

None of these use AI. They're code (`src/lib/live/today.ts`) plus open data, so they're instant, free and can't invent places.

| Button           | What happens                                                                                                                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Running late** | The stop you're late for starts 15 min from now, and later stops move back. Free time between stops is used up first (gaps shrink to 10–30 min). If the day would run too late, the **least-wanted stop is dropped**: most 👎 votes first, then optional extras, never a meal first. |
| **It's raining** | For the next outdoor stop (nature/activity), it finds **indoor places open at that time** within ~1 km (museums, malls, cinemas) on OpenStreetMap. Tap **Swap** to put one in its place.                                                                                             |
| **Hungry now**   | It finds **restaurants and cafés open now** near you (or near your current stop). Vegetarian-friendly places come first if anyone in the group is vegetarian (from the Phase 4 quiz). Tap **Add** and it's slotted in now, with later stops moved if needed.                         |

You always see the change first ("🕒 Nishiki Market: 12:00 → 12:55 · ➖ Pontocho Alley"), then tap **Update the plan**. It goes through the same suggestion system as Phase 4: the owner's changes apply straight away, and anyone else's go to the owner to approve.

**Nearby search** (`src/lib/live/nearby.ts`, `/api/nearby`): Nominatim structured search inside a ~1 km box. Results are filtered to the right kinds of place (the keyword search also matches bus stops), and each is checked with the Phase 3 opening-hours parser for "now". The list shows known-open places first, then "hours unknown", then nearest. Searches are cached for a day per ~100 m.

### 6.30 Phase 5 · Export, and spending vs plan

- **Export → Add to calendar (.ics):** one calendar event per stop on the real dates (`src/lib/export/export.ts`). It works with Google Calendar, Apple Calendar and Outlook. Times are "floating" (no time zone), so 09:00 shows as 09:00 wherever you are. Special characters are escaped and long lines folded as the calendar standard (RFC 5545) requires.
- **Export → Open in Google Maps:** each day as a route with the stops as waypoints.
- **Money tab → Spending vs plan:** per person, per category, up to today: spent vs the plan's estimates. It only nudges on real overspend ("You're 20% over on food"). Hotels and transport often aren't in the day plan, so they're shown but never flagged.

### 6.31 Phase 5 · Works offline

- A **service worker** (`public/sw.js`, hand-written, no library) is a small script the browser runs in the background. It sits between the app and the internet:
  - **Pages you've opened** (your trips): the network first, the saved copy when offline.
  - **App code:** saved once and reused (file names change with each release, so it's never stale).
  - **Map tiles, fonts and icons** from OpenFreeMap: saved once and reused.
  - **Never** sign-in, `/api` or the database: those always go online.
- **"Save for offline"** (Today tab) downloads the map around every stop (`src/lib/offline/`): standard map-tile maths, zoom 10–14, at most 1,200 tiles, one area per city for multi-city trips.
- With no connection, the trip still opens and a banner says "You're offline. Showing your saved plan". Changes need a connection.
- A browser test switches the network off and reloads the trip to prove it.

### 6.32 Phase 6 · Your travel style (memory)

![Your travel style: what the planner has learned, where from, and how to remove it](screenshots/travel-style.png)

The planner remembers what you like, so new plans fit you from the first message.

- **Where it learns from** (`src/lib/memory/learn.ts`, plain code, no AI):
  - your latest taste-quiz answers (pace, what you love, what you're "not into", diet, dealbreakers);
  - the stops you voted 👍 or 👎;
  - patterns across your saved trips ("Often plans food stops");
  - notes you type ("I don't eat pork").
- **How the planner uses it:** each memory is turned into an **embedding**, a list of 768 numbers that captures its meaning (Gemini's free embedding model), and stored in Postgres with **pgvector**. When you ask for a trip, the planner always gets your own notes, diet and pace. Then it gets the memories **most similar to this request**: planning a food trip pulls up the market you loved. Your pace becomes a firm rule, because AI models drift from soft preferences. Your words in the chat always win.
- **You're in control:**
  - **My style** (header) shows everything it knows and where each line came from;
  - ✕ forgets a line for good;
  - **Turn memory off** deletes it all;
  - the **"Personalised with your travel style"** chip above the chat switches it off for one conversation.

  Only you can see it: not the people you travel with, and never public pages (Row Level Security).
- **Search your trips by meaning:** on **My trips**, "street food" finds the trip with the night market, even if those words aren't in it. Every trip is embedded from its title, days and stops.

### 6.33 Phase 6 · The travel journal and photos

![The travel journal, written from what really happened](screenshots/journal.png)

- **Journal tab → Write our journal.** The AI writes the story of the trip, one entry per day with a highlight. It works from **facts the code gathers**, never from imagination (`src/lib/journal/`):
  - the stops you actually visited (ticked on the Today tab; otherwise all planned stops);
  - the group's favourites (more 👍 than 👎);
  - distances and spending per person;
  - your photos.
- Code checks the result: each day's highlight must be a stop from that day, or it's corrected. An AI judge in the evals looks for any invented claim.
- **Add photos:** every member can add photos to the trip.
  - **Placement:** each photo goes on the right day and stop automatically: first by the location stored in the photo (within 400 m of a stop), else by the time it was taken.
  - **Upload:** photos are shrunk in the browser first (4 MB → ~300 KB). Re-drawing them also removes the hidden location data from the file.
  - **Privacy:** they live in a **private** storage area that only the trip's members can open, through links that expire after an hour.

### 6.34 Phase 6 · Public trip pages, Explore, and copying a trip

![A public trip page: plan, map, journal and Copy this trip](screenshots/public-trip.png)

- **Journal tab → Share a public page** (owner only) creates a link like `/t/kyoto-with-friends-k3x9qa` that anyone can open without an account.
- **It's a cleaned copy, not your live trip:**
  - never names, votes, spending, photos or contact details;
  - later edits appear only when you press **Update public page**;
  - **Stop sharing** takes it down.
- **Checked before it goes live:** an AI moderation check blocks hate, harassment, sexual content, illegal activity, spam and personal details. It allows normal travel such as bars, casinos, honest bad reviews and history tours. If the check can't run, nothing is published. Only the server can write public pages, so the check can't be skipped.
- **Copy this trip:** a visitor signs in, and the trip becomes theirs to date, change and share. The page shows how many travellers copied it, counting each person once.
- **Explore** (header) lists shared trips, searchable by place.
- **Good on Google and in chats:**
  - every public page is rendered on the server;
  - it carries schema.org **TouristTrip** data;
  - it's listed in `sitemap.xml`;
  - it has a generated **link-preview picture** (below) drawn from the real route, shown when the link is pasted into WhatsApp, Slack or LinkedIn.

![The link preview drawn from the trip's real route](screenshots/share-card.png)

## 7. Tour of the code

```
travel-companion/
├── src/
│   ├── app/                         ← pages and server routes (Next.js App Router)
│   │   ├── layout.tsx               ← wraps every page: fonts, theme, toasts, map CSS
│   │   ├── page.tsx                 ← "/" landing page
│   │   ├── plan/page.tsx            ← "/plan" the planner (chat + map + day list)
│   │   ├── trips/page.tsx           ← "/trips" my saved trips            (Phase 1)
│   │   ├── trips/[id]/page.tsx      ← "/trips/<id>" one saved trip       (Phase 1)
│   │   ├── trips/actions.ts         ← Server Actions: save/delete trip, invites, members, expenses
│   │   ├── join/[token]/page.tsx    ← invite link landing page (Phase 2)
│   │   ├── api/receipt/route.ts     ← receipt photo → expense fields (Phase 2)
│   │   ├── api/check/route.ts       ← trip health check (Phase 3)
│   │   ├── api/replan/route.ts      ← re-plan a trip for the group → suggestion (Phase 4)
│   │   ├── api/nearby/route.ts      ← real places open now near a point (Phase 5)
│   │   ├── api/journal/route.ts     ← writes the travel journal from the trip's facts (Phase 6)
│   │   ├── style/                   ← "Your travel style" page + its actions (Phase 6)
│   │   ├── share/actions.ts         ← publish / take down / copy a public trip (Phase 6)
│   │   ├── t/[slug]/                ← public trip page + its link-preview image (Phase 6)
│   │   ├── explore/, sitemap.ts, robots.ts ← shared trips, for people and search engines (Phase 6)
│   │   ├── preview/trip/            ← test-only demo of a shared trip (off in production)
│   │   ├── login/page.tsx, privacy/page.tsx
│   │   ├── api/chat/route.ts        ← AI endpoint: validate → limit → stream with tools
│   │   ├── auth/callback/route.ts, auth/signout/route.ts
│   │   ├── manifest.ts, icon.svg    ← "install as app" info and icon
│   │   └── globals.css              ← Tailwind setup, brand colours, map markers
│   ├── components/
│   │   ├── planner/planner.tsx      ← shared state for chat ↔ map ↔ day list (Phase 1)
│   │   ├── chat/chat-panel.tsx      ← chat UI, progress states, itinerary cards
│   │   ├── map/trip-map.tsx         ← MapLibre map: markers, routes, fit, focus
│   │   ├── itinerary/itinerary-panel.tsx ← day tabs + stop list + budget (Phase 1)
│   │   ├── itinerary/health.tsx, use-health-check.ts ← trip check UI + Fix button (Phase 3)
│   │   ├── trips/trip-view.tsx      ← shared trip: map, votes, Realtime, presence (Phase 2)
│   │   ├── trips/expenses-view.tsx  ← Money tab: balances, settle up, add/scan expense (Phase 2)
│   │   ├── trips/people-view.tsx    ← People tab: members, online, invite link (Phase 2)
│   │   ├── trips/group-view.tsx     ← Group tab: quiz, fairness, re-plan, suggestions (Phase 4)
│   │   ├── trips/today-view.tsx     ← Today tab: now/next, running late, rain, hungry, offline (Phase 5)
│   │   ├── trips/journal-view.tsx   ← Journal tab: photos, the AI journal, share card (Phase 6)
│   │   ├── share/public-trip.tsx    ← the public, read-only trip page (Phase 6)
│   │   ├── style/style-view.tsx     ← what the planner knows about you (Phase 6)
│   │   ├── itinerary/export-menu.tsx ← Export: calendar file + Google Maps (Phase 5)
│   │   ├── service-worker.tsx       ← registers the offline service worker (Phase 5)
│   │   ├── auth/…, site-header.tsx, theme-toggle.tsx
│   │   └── ui/                      ← shadcn/ui building blocks (button, input…)
│   ├── lib/
│   │   ├── itinerary/schema.ts      ← THE itinerary shape (Zod) used everywhere (Phase 1)
│   │   ├── itinerary/locate.ts      ← adds coordinates to every place (Phase 1)
│   │   ├── geo/geocode.ts           ← Photon → Nominatim chain, cache, circuit breaker (Phase 1)
│   │   ├── geo/distance.ts          ← distance + bounding box maths
│   │   ├── ai/tools.ts              ← the planItinerary tool + model summary (Phase 1)
│   │   ├── ai/repair.ts             ← fixes near-miss tool calls (Phase 1)
│   │   ├── ai/receipt.ts            ← Gemini vision → receipt fields (Phase 2)
│   │   ├── money/fx.ts              ← currency conversion (Frankfurter, cached) (Phase 2)
│   │   ├── money/settle.ts          ← balances + fewest-payments settle up (Phase 2)
│   │   ├── reality/check.ts         ← trip check: hours, travel, weather, holidays → report (Phase 3)
│   │   ├── reality/hours.ts, travel.ts, weather.ts, holidays.ts ← one data source each (Phase 3)
│   │   ├── reality/reflow.ts        ← code fixes the timing (Phase 3)
│   │   ├── reality/fix.ts           ← the "Fix this day" request (Phase 3)
│   │   ├── group/preferences.ts     ← the quiz: pace, interests, budget, dealbreakers (Phase 4)
│   │   ├── group/fairness.ts        ← per-person fairness score, group = lowest (Phase 4)
│   │   ├── group/replan.ts, run.ts, load.ts ← the group re-plan request + AI call (Phase 4)
│   │   ├── live/today.ts            ← trip-mode logic: now/next, running late, add/swap stops (Phase 5)
│   │   ├── live/nearby.ts           ← open-now places nearby from OpenStreetMap (Phase 5)
│   │   ├── export/export.ts         ← .ics calendar + Google Maps route URLs (Phase 5)
│   │   ├── money/vs-plan.ts         ← spending vs plan (Phase 5)
│   │   ├── offline/tiles.ts, save.ts ← which map tiles to save, and saving them (Phase 5)
│   │   ├── ai/embed.ts              ← text → embedding (Gemini, free) (Phase 6)
│   │   ├── memory/learn.ts, sync.ts ← learn your travel style; recall what matters for a request (Phase 6)
│   │   ├── memory/trip-search.ts    ← search your trips by meaning (Phase 6)
│   │   ├── journal/facts.ts, write.ts, photo-file.ts ← photo placement, journal facts, the AI writer (Phase 6)
│   │   ├── share/snapshot.ts, moderate.ts, public.ts ← what goes public, moderation, SEO data (Phase 6)
│   │   ├── ai/models.ts             ← model chain + fallback middleware
│   │   ├── ai/prompt.ts             ← the AI's instructions (system prompt)
│   │   ├── supabase/…               ← browser/server clients + generated DB types
│   │   ├── ratelimit.ts, tracing.ts, env.ts, utils.ts
│   │   └── **/*.test.ts             ← 99 unit tests
│   ├── proxy.ts                     ← runs before requests: refresh session
│   └── instrumentation*.ts          ← start-up: tracing, Sentry, PostHog
├── supabase/migrations/
│   ├── …_init.sql                   ← tables, PostGIS, Row Level Security
│   ├── …_save_and_load_trips.sql    ← save_trip() / get_trip() functions (Phase 1)
│   ├── …_table_grants.sql           ← permissions for signed-in users (Phase 1)
│   ├── …_collaboration.sql          ← members, invites, votes, expenses, Realtime (Phase 2)
│   ├── …_get_trip_ids.sql           ← place ids for votes (Phase 2)
│   ├── …_trip_dates.sql             ← trips keep real dates + country (Phase 3)
│   └── …_group_planning.sql         ← quiz answers, suggestions, apply_proposal() (Phase 4)
├── supabase/tests/collaboration_rls.sql ← 14-check security test, rolled back (Phase 2)
├── supabase/tests/group_planning_rls.sql ← quiz + suggestion security test (Phase 4)
├── evals/                           ← promptfoo AI-quality evals (Phase 1)
│   ├── promptfooconfig.yaml         ← 6 trip requests × 7 checks
│   ├── receipts.yaml, receipt-provider.ts, fixtures/ ← 3 receipt evals (Phase 2)
│   ├── health.yaml, health-provider.ts ← plan → check → Fix → check (Phase 3)
│   ├── group.yaml, group-provider.ts ← solo plan → group re-plan → fairness + AI judge (Phase 4)
│   └── provider.ts                  ← runs the real planning pipeline
├── e2e/smoke.spec.ts                ← browser tests (Playwright), incl. a live AI plan
├── public/sw.js                     ← the offline service worker (Phase 5)
├── scripts/copy-maplibre-worker.mjs ← copies the map worker into /public
├── .github/                         ← CI, Supabase keep-alive, Dependabot
├── docs/
│   ├── PROJECT-GUIDE.md             ← this file
│   ├── EVALS.md                     ← eval method + results
│   ├── ROADMAP.md                   ← phases 3–6 and what makes this better than a chat answer
│   ├── decisions/                   ← why key choices were made (ADRs 0001–0011)
│   └── screenshots/
├── README.md, LEARNING.md, AGENTS.md (notes for AI coding agents, written by Next.js)
├── .env.example                     ← empty template of settings (safe to share)
├── .env, .env.local                 ← REAL keys: gitignored, never pushed
└── package.json, biome.json, vitest.config.mts, playwright.config.ts, vercel.json …
```

---

## 8. Quality: tests, checks and automation

| Check                                                       | What it proves                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Command                                                                                     |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| **Biome**                                                   | Code has no lint problems and is consistently formatted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `pnpm lint`                                                                                 |
| **TypeScript**                                              | No type errors                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `pnpm typecheck` (also part of build)                                                       |
| **Vitest: 99 unit tests**                                   | AI fallback (request fails, stream fails before output, everything fails); geocoding (Photon → Nominatim fallback, circuit breaker, 80 km distance check, errors never cached, name variants); locating places (OSM → AI estimate → no pin); tool-call repair; the model summary; concurrency limiter; settle-up maths; currency conversion; lookup time budget; multi-city plausibility; opening-hours parsing; the full trip check with fake services (incl. all down); train estimates; reflow; same-name places; **fairness scoring (love vs dislike, lowest-person rule, budget with optional extras, pace, 👎 votes, quiz skipped) and the group re-plan request**; **trip mode (now/next, running late re-timing and dropping, add/swap stops), .ics and Google Maps export, offline tile maths, spending vs plan**; **no server file calls a browser-only function** | `pnpm test`                                                                                 |
| **Playwright: 37 browser tests**                            | Phase 0–1 flows, plus: shared trip (vote toggling, settle-up, expense form, People/invite) on desktop + mobile; bad invite link; signed-out trip page → sign-in and back; receipt API needs sign-in; **a cut-off reply shows Try again**; **trip check shows problems and Fix sends them to the AI**; **group planning: quiz → fairness → re-plan → preview → apply**; **trip mode: what's next, running late, hungry now, rain swap; calendar download; spending vs plan; a trip reloads while offline** (desktop + mobile)                                                                                                                                                                                                                                                                                                                                                 | `pnpm build && pnpm test:e2e`                                                               |
| **Database test** (SQL, rolled back)                        | `save_trip` → `get_trip` round-trips coordinates; another user can't read the trip                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | run by hand via the Supabase API (see [decision 0005](decisions/0005-ai-itinerary-tool.md)) |
| **Collaboration security test** (SQL, rolled back)          | 14 checks across owner / friend / stranger: join, read, vote, split, hijack attempts, removal, revoked links                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `supabase/tests/collaboration_rls.sql` via the Supabase API                                 |
| **Group planning security test** (SQL, rolled back)         | Quiz answers and suggestions: only members see them, you only answer for yourself, only the owner applies, votes carry over, no double-apply                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `supabase/tests/group_planning_rls.sql` via the Supabase API                                |
| **promptfoo: 6 planner evals × 7 checks + 3 receipt evals** | The _quality_ of real itineraries: right days, pace, places on the map, times in order, budget, city, speed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `pnpm eval` (uses free AI quota, so run on demand, not in CI)                               |
| **promptfoo: 4 reality-check evals**                        | Plan → check → one Fix → check, on tricky dates; days passing 67% → 83%                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `pnpm eval:health`                                                                          |
| **promptfoo: 13 Phase 6 evals**                             | Memory (same request without vs with a traveller's memory: style fit 40–80% → 100%), journal faithfulness (AI judge: no invented claims), moderation (8/8 allow/block)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **SQL security tests** (rolled back)                        | Who can read and change what: memories, journals, photo rows and files, public pages, copy counts (`supabase/tests/*.sql`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **promptfoo: 4 group evals**                                | Solo plan → group re-plan: fairness (code), dealbreakers (AI judge), everyone served, budget, votes respected                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `pnpm eval:group`                                                                           |
| **Production build**                                        | The whole app compiles                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `pnpm build`                                                                                |
| **Post-deploy smoke test**                                  | After every Vercel deploy: key pages return 200, map worker served, marker styles present in the live CSS, `/trips` guarded                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | automatic (`post-deploy-smoke.yml`), or `node scripts/smoke-live.mjs <url>`                 |

**On GitHub (automatic)**

- **CI** (`ci.yml`): on every push and pull request, runs lint → unit tests → build. A green tick means it's healthy.
- **Supabase keep-alive** (`supabase-keepalive.yml`): Monday and Thursday, calls the database's `heartbeat()` so the free project never pauses. Uses only public values, so it needs no secrets.
- **Dependabot**: weekly pull requests for package updates, monthly for Actions.
- **Post-deploy smoke test** (`post-deploy-smoke.yml`): Vercel tells GitHub when a deployment succeeds; this workflow then checks the live URL with plain HTTP requests (no AI calls).

---

## 9. Outside services and accounts

All on **free plans**, no payment methods added, all registered to **leehaoguang@gmail.com**. The exact logins, project IDs and keys are in your private `.env` file (gitignored).

| Service          | Job in this project          | Signed in with        | Region    |
| ---------------- | ---------------------------- | --------------------- | --------- |
| Supabase         | Database + sign-in           | GitHub (leehaoguang)  | Singapore |
| Google Cloud     | "Sign in with Google" client | Google                | —         |
| Google AI Studio | Gemini API key (main AI)     | Google                | —         |
| OpenRouter       | Backup AI ($0 credit limit)  | GitHub                | —         |
| Upstash          | Redis for rate limits        | GitHub                | Singapore |
| PostHog          | Analytics                    | GitHub                | US        |
| Sentry           | Error tracking               | GitHub                | US        |
| Langfuse         | AI tracing                   | GitHub                | EU        |
| OpenFreeMap      | Map tiles                    | no account needed     | —         |
| GitHub           | Code + CI                    | leehaoguang           | —         |
| Vercel           | Hosting                      | _(connect at deploy)_ | —         |

**Which keys are secret?** Anything that lets someone _spend your quota or change data_ is secret and server-only: AI keys, Upstash token, Langfuse secret, Supabase access token, Google client secret. Keys starting with `NEXT_PUBLIC_` (Supabase URL + publishable key, PostHog key, Sentry DSN) are **meant** to be public and are protected by other means (RLS, origin checks).

---

## 10. Skills this project demonstrates

Use this when talking to recruiters or writing your resume.

| Skill                                                                                                                                         | Where it shows up                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **AI engineering**: LLM integration, streaming, prompt design                                                                                 | `/api/chat`, `prompt.ts`, `useChat`                                                               |
| **AI agents & tool calling**: structured output, multi-step tool loop, controlling what the model sees, repairing bad tool calls              | `ai/tools.ts`, `ai/repair.ts`, [decision 0005](decisions/0005-ai-itinerary-tool.md)               |
| **LLM evaluation**: designing evals, finding and fixing real failures (60% → 100%)                                                            | `evals/`, [EVALS.md](EVALS.md)                                                                    |
| **Multimodal AI**: vision + structured output (receipt → data), evals with adversarial fixtures                                               | `ai/receipt.ts`, `evals/receipts.yaml`                                                            |
| **Realtime collaboration**: WebSockets, presence, optimistic UI, private channels secured by RLS                                              | `trip-view.tsx`, `…_collaboration.sql`                                                            |
| **Multi-tenant authorization**: role-based RLS (owner/editor/stranger), invite tokens, security tests                                         | `…_collaboration.sql`, `supabase/tests/`                                                          |
| **Production debugging**: reading serverless logs, finding a timeout, fixing it with time budgets and graceful degradation                    | section 6.20                                                                                      |
| **Money maths**: currency conversion, cent-exact splits, minimal-transfer settle-up algorithm                                                 | `money/`                                                                                          |
| **Integrating real-world data**: routing engines, opening-hours specs, weather APIs, holidays; time budgets and graceful degradation          | `src/lib/reality/`                                                                                |
| **Agent design: tool feedback loops**: checking the AI's output with code, feeding facts back, and moving arithmetic out of the model         | `reflow.ts`, `fix.ts`, section 6.23                                                               |
| **Multi-objective / fair AI planning**: preference modelling, a code-scored fairness metric (max-min), constraining an LLM with hard rules    | `src/lib/group/`, sections 6.25–6.27                                                              |
| **LLM-as-judge evals**: a second AI call grading the first (dealbreakers), with its limits documented                                         | `evals/group-provider.ts`, [EVALS.md](EVALS.md)                                                   |
| **Long-term memory with embeddings / pgvector**: retrieval of the memories relevant to a request (RAG over your own history), semantic search | `src/lib/memory/`, `match_memories`                                                               |
| **Grounded content generation**: facts computed in code, AI only writes, output checked in code + LLM-as-judge evals                          | `src/lib/journal/`                                                                                |
| **Trust & safety**: AI moderation that fails closed, PII redaction, moderated snapshots, privileged writes only on the server                 | `src/lib/share/`, `src/app/share/actions.ts`                                                      |
| **SEO & social previews**: server rendering, JSON-LD, Open Graph, generated preview images, sitemap/robots                                    | `src/app/t/[slug]/`, `sitemap.ts`                                                                 |
| **Offline-first web apps**: service workers, caching strategies (cache-first, network-first, stale-while-revalidate), map tile maths          | `public/sw.js`, `src/lib/offline/`                                                                |
| **Deterministic re-planning**: scheduling under constraints in code (re-timing, dropping by priority), fast and testable                      | `src/lib/live/today.ts`                                                                           |
| **Standards & interoperability**: iCalendar (RFC 5545), Google Maps URLs, browser Geolocation                                                 | `src/lib/export/`, `today-view.tsx`                                                               |
| **Approval workflows / versioned data**: suggestions, preview, owner-only apply in one transaction, votes carried over                        | `trip_proposals`, `apply_proposal()`, [decision 0009](decisions/0009-fair-group-planning.md)      |
| **Integrating unreliable third-party APIs**: fallback chains, circuit breaker, rate-limit queue, caching, usage-policy compliance             | `geo/geocode.ts`, [decision 0006](decisions/0006-geocoding-chain.md)                              |
| **AI reliability**: multi-provider fallback, failure modes of free models                                                                     | `models.ts` + tests, [decision 0002](decisions/0002-ai-provider-fallback.md)                      |
| **LLM observability**: tracing prompts, tokens, latency, model used                                                                           | Langfuse + OpenTelemetry                                                                          |
| **Full-stack web**: modern React/Next.js, server components, partial prerendering                                                             | `src/app`, `src/components`                                                                       |
| **Database design & security**: relational schema, PostGIS, Row Level Security, triggers, transactional SQL functions, testing RLS            | migration SQL, `save_trip` / `get_trip`                                                           |
| **Authentication**: OAuth 2.0 (Google), magic links, secure session cookies                                                                   | `auth/*`, `proxy.ts`, Google Cloud setup                                                          |
| **System design under constraints**: zero-cost architecture, rate limiting, keeping free tiers alive                                          | [decisions 0001](decisions/0001-free-tier-stack.md), [0004](decisions/0004-security-and-quota.md) |
| **Geospatial / maps**: vector maps, WebGL, Web Workers, geocoding, GeoJSON layers, distance maths                                             | `trip-map.tsx`, `geo/`, [decision 0003](decisions/0003-maps-maplibre-openfreemap.md)              |
| **Testing**: unit (with fake network), end-to-end on desktop and mobile including live AI, database security tests                            | `*.test.ts`, `e2e/`                                                                               |
| **DevOps / CI**: GitHub Actions, scheduled jobs, dependency automation                                                                        | `.github/`                                                                                        |
| **Product & UX**: responsive design, dark mode, accessible components, friendly errors                                                        | UI components                                                                                     |
| **Engineering communication**: decision records, docs, learning log                                                                           | `docs/`, `LEARNING.md`                                                                            |

**Resume bullet ideas (after launch, add real numbers from PostHog):**

- _Built and launched a free AI travel-planning web app (Next.js 16, Vercel AI SDK, Supabase) where an LLM agent plans day-by-day itineraries via tool calling and draws them on an interactive map, used by N travellers to plan M trips._
- _Built an LLM eval suite (promptfoo) that caught budget-currency and trip-length errors; raised pass rate from 60% to 100% through prompt and pipeline fixes._
- _Verified AI-generated places against OpenStreetMap with a fault-tolerant geocoding chain (fallback provider, circuit breaker, policy-compliant rate limiting, 30-day Redis cache)._
- _Designed a multi-provider LLM fallback layer that recovers from mid-stream model failures, keeping the assistant available on free-tier models; traced every call with OpenTelemetry/Langfuse._
- _Built group trip planning where each traveller's preferences feed an LLM re-plan, scored per person with a max-min fairness metric and checked by an LLM-as-judge eval; changes go through an owner-approved suggestion workflow._
- _Added long-term "travel-style memory" with embeddings and pgvector, an AI travel journal grounded in computed facts, and moderated public trip pages with SEO and generated social previews; evals show style fit 40–80% → 100%._
- _Built an offline-capable "trip mode" (service worker, cached map tiles) that re-plans the day in code when travellers run late, hit rain or get hungry, using live OpenStreetMap opening hours._
- _Secured user data with Postgres Row Level Security and protected a shared AI quota with layered Redis rate limiting._

---

## 11. How to run, change and deploy it

### Run locally

```bash
pnpm install          # also copies the map worker into public/
pnpm dev              # http://localhost:3000 with live reload
```
Or production mode: `pnpm build && pnpm start`.

### Common changes

| I want to…                                       | Do this                                                                                                                                              |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change how the AI talks / plans                  | Edit `src/lib/ai/prompt.ts`, then run `pnpm eval` to check quality didn't drop                                                                       |
| Add a field to itineraries (e.g. "booking link") | Add it to `src/lib/itinerary/schema.ts`; the AI form, types and UI pick it up. Add a DB column + update `save_trip`/`get_trip` if it should be saved |
| Add a new eval case                              | Add a `tests:` entry in `evals/promptfooconfig.yaml`                                                                                                 |
| See eval results in a web page                   | `pnpm eval:view`                                                                                                                                     |
| Use different AI models                          | Set `AI_MODELS=google:…,openrouter:…` in `.env.local`                                                                                                |
| Change message limits                            | Edit numbers in `src/lib/ratelimit.ts`                                                                                                               |
| Change brand colours                             | Edit `--primary` in `src/app/globals.css`                                                                                                            |
| Change the database                              | Add a new SQL file in `supabase/migrations/`, run `pnpm db:push`, then `pnpm db:types`                                                               |
| Check code before pushing                        | `pnpm lint && pnpm test && pnpm build && pnpm test:e2e`                                                                                              |

### How it's deployed (live)

| What          | Value                                                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live URL      | <https://trip-companion-ai.vercel.app>                                                                                                                                     |
| Host          | Vercel, Hobby (free) plan, project `travel-companion`                                                                                                                      |
| Server region | `sin1` Singapore, set in `vercel.json` (same region as the database)                                                                                                       |
| Deploys       | **Automatic.** Every push to `main` on GitHub builds and goes live in about a minute. Pull requests and other branches get their own _preview_ URL.                        |
| Settings      | 12 environment variables in Vercel → Project → Settings → Environment Variables. The 4 secret ones are marked _Sensitive_: Vercel will never show them again, even to you. |

**How a change goes live:** edit code → `git push` → GitHub Actions runs the checks (CI) **and** Vercel builds and deploys at the same time → the new version is live at the URL above. If a build fails, Vercel keeps the previous version online.

**Wired to the live URL:**

- **Supabase Auth:** Site URL = live URL; allowed redirects = live URL, Vercel preview URLs, localhost.
- **Google sign-in:** home page, privacy page and authorized domain = live URL; status _In production_.
- **Keep-alive:** the GitHub Action calls the database twice a week using only public values, so it needs no GitHub secrets.

**To redeploy without a code change:** Vercel dashboard → `travel-companion` → Deployments → ⋯ → _Redeploy_.

---

## 12. Problems we hit and how they were solved

| Problem                                                        | Cause                                                                                                             | Fix                                                                                                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| AI reply cut off with "An error occurred"                      | Gemini accepted the request, then said "high demand" mid-stream                                                   | Stream-aware fallback (`startedStream`)                                                                            |
| Only 6 of 10 places got map pins (Phase 1)                     | Parallel lookups were rate-limited by Photon, and failures were cached as "not found"                             | Never cache errors; 2-at-a-time; Nominatim fallback; circuit breaker                                               |
| Photon stopped answering this computer entirely                | Too many test requests from one IP                                                                                | Fallback chain + cache means the app keeps working; AI estimate as last resort                                     |
| "I couldn't build that itinerary" flashed in chat              | Free model sent a near-miss tool call (missing `title`, key `-destination`)                                       | `repairToolCall` fixes it; UI hides errors the AI recovered from                                                   |
| Signed-in users couldn't save anything                         | Tables had no grants for the `authenticated` role (RLS doesn't grant access)                                      | `…_table_grants.sql`, found by the SQL test before any user hit it                                                 |
| $1,500 budget stored as 1,500 JPY                              | AI copied the number without converting currency                                                                  | Prompt + schema description; caught by evals                                                                       |
| "A weekend" planned as 3 days                                  | Ambiguous wording                                                                                                 | Explicit rule in the prompt; caught by evals                                                                       |
| Live map markers showed as tiny bare numbers                   | Vercel restored a stale build cache, so the deployed CSS lacked the new marker styles (local builds were fine)    | Redeployed once without cache; added a **post-deploy smoke test** that checks the live CSS after every deploy      |
| A real 8-day request ("taipei, 12 may-19may") never answered   | Vercel function hit its 60 s limit verifying 40+ places; the cut-off stream left the chat spinning                | 20 s lookup budget with fallback to AI estimates; 120 s limit; "Try again" on cut-off replies (section 6.20)       |
| "2 weeks in Japan" showed 2/28 pins                            | Safety check measured distance from the centre of Japan                                                           | Search near each place's AI estimate; adaptive plausibility radius                                                 |
| "12–19 May" planned as 7 days                                  | Off-by-one on inclusive dates                                                                                     | Prompt rule + eval case                                                                                            |
| "Louvre → Café Marly: 53 min by taxi" (it's inside the Louvre) | Map search matched a different Café Marly 17 km away (accepted within 30 km of the AI's estimate)                 | Pick the candidate nearest the estimate; accept only within 8 km of it                                             |
| Tokyo → Nikko estimated at ~3 h                                | Long legs estimated from driving time                                                                             | Long legs (40+ km) estimated as a train                                                                            |
| AI "fixed" a closing-time problem by moving the stop _later_   | Language models are bad at clock arithmetic                                                                       | Code reflows times; the AI only chooses places                                                                     |
| Dark-mode map was blank                                        | MapLibre's background worker couldn't load under the Turbopack bundler                                            | Serve the worker from `/public` + `setWorkerUrl()`                                                                 |
| AI text showed raw `**stars**`                                 | Plain text rendering                                                                                              | Streamdown markdown renderer                                                                                       |
| End-to-end tests timed out                                     | Our own rate limiter (8/hour for guests) blocked the test runs                                                    | Test-only `RATE_LIMIT_DISABLED=1`                                                                                  |
| Package install failed                                         | Old pnpm (10.4) rejected the generated workspace file                                                             | Moved its settings into `package.json`                                                                             |
| Free database could pause                                      | Supabase pauses idle free projects after ~7 days                                                                  | Twice-weekly heartbeat GitHub Action                                                                               |
| "Penang: 0% of places verified" in an eval run                 | The free map search was overloaded after heavy testing, so places fell back to the AI's estimate                  | Re-ran directly: 10/10 verified; nothing to fix, just shared-service limits                                        |
| Every saved trip crashed on open ("This page couldn't load")   | The server page called a helper that lived in a browser-only file; demo-page tests never ran that path            | Moved the helper to a shared file; a test now fails if any server file imports a function from a browser-only file |
| Publishing public pages would have failed in production        | The server's secret key had no permission on the new table (tables made through the Management API get no grants) | The SQL security test caught it before launch; added the one grant publishing needs                                |
| The AI ignored "relaxed pace" from memory                      | A soft note in the instructions; models drift from preferences                                                    | The remembered pace became an explicit rule (at least / at most stops a day); eval fit 80% → 100%                  |
| Journals invented details ("a lot of stairs")                  | An example title in the AI's instructions leaked into the output                                                  | Removed examples that state facts; an AI judge in the evals checks every claim                                     |
| Export menu wouldn't open                                      | A menu section label must sit inside a group, so the menu failed to render                                        | Wrapped it in a group; a browser test downloads the calendar file                                                  |
| Langfuse "traces" API returned nothing                         | Langfuse retired that API in Nov 2026                                                                             | Use the v2 observations API to verify traces                                                                       |

---

## 13. Glossary

- **API / endpoint**: a URL the app's code calls to get or send data (e.g. `/api/chat`).
- **CI (Continuous Integration)**: automatic checks that run whenever code is pushed.
- **CDN**: servers around the world that deliver pages quickly.
- **Component**: a reusable piece of UI (a button, the chat panel).
- **Environment variable**: a setting (often a secret key) given to the app from outside the code.
- **Fallback**: automatically switching to a backup when the main option fails.
- **Optimistic UI**: update the screen immediately, then save in the background (and undo if it fails).
- **Open redirect**: a bug where a link can send people to another website after sign-in; prevented by only allowing same-site `next` paths.
- **Presence**: knowing who is currently looking at the same page (the green "online" dots).
- **Realtime / WebSocket**: a connection that stays open so the server can push updates to the browser instantly.
- **Settle up**: the list of payments that makes everyone's spending fair.
- **Time budget**: a hard limit on how long a step may take, after which the app uses a fallback instead of waiting.
- **Embedding**: a list of numbers that captures what a piece of text means, so similar meanings ("ramen" and "noodle bar") have similar numbers.
- **pgvector**: a Postgres add-on that stores embeddings and finds the most similar ones quickly.
- **Moderation**: checking content before it's published, to block abuse, spam and personal details.
- **Open Graph / link preview**: the title and picture a chat app shows when you paste a link.
- **Structured data (JSON-LD)**: a hidden description of the page in a standard format that search engines read.
- **Service worker**: a small script the browser runs in the background that can answer requests from saved copies, so the app works offline.
- **Map tiles**: the map is cut into small square pieces per zoom level; saving the ones around your stops makes the map work offline.
- **iCalendar (.ics)**: the standard calendar file format every calendar app can import.
- **Geolocation**: the browser feature that tells a website where you are, only after you allow it.
- **Fairness score / max-min fairness**: judge a group plan by how well it serves the _least-served_ person, not the average.
- **LLM-as-judge**: using a second AI call to grade the first AI's output against a rubric.
- **Suggestion / proposal**: a proposed new version of the plan that the owner previews and approves before it replaces the current one.
- **Constraint check**: verifying a plan against hard rules (open at that time? reachable in time?).
- **Reflow**: recomputing start times so each stop is reachable after the previous one.
- **Routing engine**: software that finds the best path along roads/footpaths and how long it takes (OSRM).
- **Agent / agent loop**: an AI that can take actions (call tools), look at the results, and decide what to do next.
- **Circuit breaker**: after a service fails, stop calling it for a while so you don't make things worse.
- **Eval**: an automated test of an AI's _output quality_ (not the code), scored against checks.
- **Geocoding**: turning a place name into map coordinates.
- **GeoJSON**: a standard format for map shapes like points and lines.
- **RPC (database function)**: a function stored in the database that the app can call in one request.
- **Schema / structured output**: a strict description of the data shape the AI must return (fields, types, limits).
- **Server Action**: a server function a button can call directly, without a separate API route.
- **Tool calling**: letting an AI request that your code run a function (a "tool") with arguments it fills in.
- **LLM**: Large Language Model, the AI that writes the replies.
- **Middleware**: code that wraps something to add behaviour (our fallback wraps the AI model).
- **Migration**: a versioned file that changes the database structure.
- **OAuth**: the standard behind "Sign in with Google".
- **OpenTelemetry**: an open standard for recording what software is doing (traces).
- **PostGIS**: a Postgres add-on for geographic data.
- **PWA**: Progressive Web App, a website that can be installed and act like an app.
- **Rate limiting**: capping how often someone can do something.
- **RLS (Row Level Security)**: database rules that decide which rows each user can access.
- **Serverless**: server code that runs on demand, without managing a server.
- **Streaming**: sending a response piece by piece as it's produced.
- **System prompt**: hidden instructions that shape how the AI behaves.
- **Token**: a chunk of text (about ¾ of a word) that AI models read and write; also used for "login token".
- **Web Worker**: a background thread in the browser for heavy work.
