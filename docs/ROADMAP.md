# Roadmap: what makes this different from "just ask ChatGPT or Google"

## The problem with a chat answer

Phases 0–2 produce a good-looking plan, but a chatbot can produce something similar. A plain chat answer has three weaknesses real travellers hit:

1. **It's never checked against reality.** Is the place open at that time on that day? Can you actually get from stop 2 to stop 3 in time? Will it rain? A chatbot answers confidently and doesn't check.
2. **It's for one person.** Real trips involve 2–5 people with different tastes and budgets. Each of them asking Google gets a different answer, and the group argues in WhatsApp.
3. **It's frozen.** Once you're travelling and it rains, or you're an hour late, or a place is closed, the plan is useless and you're back to searching.

## Positioning

> **The trip planner that checks reality, plans for the whole group, and fixes the plan when things change.**

## Phases

| Phase | Theme                            | What people get                                                                                                                                               | Status  |
| ----- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 0     | Foundations                      | Sign in, chat with an AI planner, interactive map, dark mode, installable app                                                                                 | ✅ Done |
| 1     | Plan                             | Day-by-day itinerary drawn on the map, verified on OpenStreetMap, edit by chatting, save                                                                      | ✅ Done |
| 2     | Together & budget                | Invite friends, live votes, shared expenses in any currency, receipt scanning, settle up                                                                      | ✅ Done |
| 3     | Reality-checked plans (pillar 1) | A **trip health check** on every plan: opening hours, real travel times, holidays, weather, with **one-tap fixes**                                            | ✅ Done |
| 4     | Fair group planning (pillar 2)   | Taste quiz for each traveller → **one plan that's fair to everyone**; votes re-shape the plan; budget per person                                              | ✅ Done |
| 5     | Live trip companion (pillar 3)   | Knows where you are and what's next: **running late / raining / hungry now** re-plans the day; works offline; calendar & Google Maps export; spending vs plan | ✅ Done |
| 6     | Memory & after the trip          | Learns your travel style across trips; auto travel journal; shareable trip pages; copy others' itineraries                                                    | ✅ Done |

Order matters. Phase 3 improves **every** plan for **every** user, even solo travellers. Phase 4 builds on the members and votes from Phase 2. Phase 5 is much stronger once plans are already checked and fit the group.

---

## Phase 3 · Reality-checked plans (pillar 1) ✅ shipped 1 Dec 2026

> **Shipped.** How it works: [PROJECT-GUIDE §6.22–6.24](PROJECT-GUIDE.md); results: [EVALS.md](EVALS.md) (days passing 67% → 83% after one Fix). Built with Nominatim lookup instead of Overpass (unreachable in testing); added **reflow** (code computes times). Follow-up: give the AI an opening-hours tool so its fixes pick places that are open.

**What the user sees.** Every plan gets a health check. Each stop and each day shows ✅ / ⚠ / ❌ with a reason, and broken parts get a **Fix** button that re-plans only that part, keeping what you liked:

```
Day 3 · Jiufen & Shifen                     ⚠ 2 issues
  ✅ 09:00 Shifen Waterfall      open 09:00–17:00
  ⚠  11:30 Shifen Old Street    1h 40m by train from the last stop; you planned 30 min
  ❌ 14:00 Jiufen Teahouse       closed on Mondays (12 May is a Monday)
  🌧 Forecast 80% rain, so the indoor alternative is ready
  [Fix this day]
```

**Checks (all free data):**

| Check                                  | Data source                                                            | Notes                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Opening hours on that weekday and time | OpenStreetMap `opening_hours` tag (Overpass API)                       | Parsed with the open-source `opening_hours` library; "unknown" when OSM has no data, and we say so            |
| Travel time between consecutive stops  | OpenRouteService (free key) / OSRM                                     | Walking for short hops, driving or transit estimate for long ones; flags days where travel + visits don't fit |
| Public holidays                        | Nager.Date API                                                         | "Closed for a national holiday" warnings, crowd warnings                                                      |
| Weather                                | Open-Meteo forecast (≤16 days); climate averages for dates further out | Rain-heavy days get indoor swaps                                                                              |
| Real dates                             | Parsed from the request ("12–19 May")                                  | Plans get actual dates, so weekdays and holidays are known                                                    |

**How it fits the existing code.**

- Itineraries gain real **dates**.
- A new `checkItinerary()` produces a structured **report**. It's shown in the panel, summarised to the model, and saved with the trip.
- The AI gets a `fixDay` path: it re-plans one day with the report as context.

**Proof it works.**

- New eval metric: **% of planned days that pass the health check**, measured before and after fixes.
- Unit tests for the opening-hours, travel-time and day-fit logic.
- A browser test for the Fix flow.

**New tech to learn:** routing engines (OpenRouteService / OSRM), Overpass API queries, the `opening_hours` parser, Open-Meteo, Nager.Date, constraint checking, and targeted re-planning (giving the agent feedback from tools).

## Phase 4 · Fair group planning (pillar 2) ✅ shipped 1 Dec 2026

> **Shipped.** How it works: [PROJECT-GUIDE §6.25–6.27](PROJECT-GUIDE.md); results: [EVALS.md](EVALS.md); why: [decision 0009](decisions/0009-fair-group-planning.md). All five bullets below are built. "Owner-approved edits" covers whole-plan suggestions (any member asks, the owner previews and applies). Follow-ups: per-stop suggestions, and an opening-hours tool the AI can call while choosing.

- **Taste quiz (30 s)** for each traveller: pace, budget, food / culture / nature / nightlife, dealbreakers ("no hiking", "vegetarian").
- **One plan that's fair to everyone.** The AI balances everyone's tastes and explains its choices ("Day 2 has Mei's night market and Arjun's museum"). A fairness score shows how well each person is served.
- **"Re-plan using our votes"**: 👎 stops are replaced, 👍 kinds of places get more weight.
- **Budget per person**, with optional extras marked for people who want to spend more.
- **Owner-approved edits** so editors can suggest changes without overwriting each other.

**Why it beats Google:** ChatGPT is one person and one conversation; group decisions are the real pain of travelling with friends.
**New tech to learn:** preference modelling, multi-objective planning, LLM-as-judge evals (fairness), versioned itineraries / suggestion workflows.

## Phase 5 · Live trip companion (pillar 3) ✅ shipped 3 Dec 2026

> **Shipped.** How it works: [PROJECT-GUIDE §6.28–6.31](PROJECT-GUIDE.md); why: [decision 0010](decisions/0010-live-trip-companion.md). Built without AI on the day: code re-times the plan, and nearby places come from OpenStreetMap with live opening hours. Offline uses a service worker that caches OpenFreeMap tiles, instead of PMTiles (same result, no new service). **Not built yet:** camera translation of menus and signs, and a voice guide. OpenStreetMap has no prices, so "cheaper dinners" isn't promised.

- **Trip mode** on the day: where you are, the time, what's next, and how to get there.
- One-tap **"Running late"** (push the day back, drop the lowest-voted stop), **"It's raining"** (indoor swaps nearby), **"Hungry now"** (open, nearby, in budget).
- **Works offline** (downloaded map area + plan); **calendar (.ics) and Google Maps export**.
- **Spending vs plan:** "You're 20% over on food; here are cheaper dinners near tomorrow's stops."
- Camera translation of menus and signs; voice guide (the original "on the trip" ideas).

**Why it beats Google:** Google Maps finds places but doesn't manage your _plan_; ChatGPT doesn't know where you are or what you've done.
**New tech to learn:** browser Geolocation, service workers / offline web apps, PMTiles offline maps, a re-planning agent loop, vision for translation, Web Speech / on-device speech models.

## Phase 6 · Memory & after the trip ✅ shipped 3 Dec 2026

> **Shipped.** How it works: [PROJECT-GUIDE §6.32–6.34](PROJECT-GUIDE.md); why: [decision 0011](decisions/0011-memory-journal-and-sharing.md). Memory is learned by code and recalled by embedding similarity (pgvector). The journal is written by AI from facts computed in code. Public pages are moderated copies that never show names, votes, spending or photos. Evals: style fit 40–80% → 100% with memory; no invented claims in journals; moderation 8/8.

- **Travel-style memory** across trips (what you saved, voted, skipped) → plans that feel personal from the first message.
- **Auto travel journal** from your route, stops and photos; **shareable trip pages**; **copy someone else's itinerary**.

**New tech to learn:** long-term memory (embeddings / pgvector), content generation, SEO and social previews, moderation.

---

## Follow-ups (after Phase 6)

All six phases are shipped. Candidates for what's next, each with something new to learn:

- **Camera translation** of menus and signs (vision models) and a **voice guide** (Web Speech API), left over from Phase 5.
- **Photos on public pages**, opt-in, with image moderation.
- **An opening-hours tool for the AI while planning**, so it checks before it writes, not just after.
- **Real-user feedback loop:** collect 👍/👎 on plans and journals, and feed them into evals.
