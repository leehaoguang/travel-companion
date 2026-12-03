# 0010 · Live trip companion: code and open data on the day, not the AI

**Context.** Plans break on the day: you're late, it rains, you're hungry, there's no signal. A chatbot doesn't know where you are or what you've done, and Google Maps finds places but doesn't manage your _plan_. Phase 5 is pillar 3 of the [roadmap](../ROADMAP.md): fix the plan when things change.

**Decision.**

- **A "Today" tab on every saved trip** (`today-view.tsx`). It works out today's trip day from the real dates, shows what's on now and next, how far away it is ("Where am I?" uses the browser's location only when you tap it), and gives one-tap directions. You can tick stops off as done (remembered on your phone). With no dates, or before the trip, it shows a preview.
- **No AI on the day; code does the work** (`src/lib/live/today.ts`, all pure functions with unit tests). It's instant, free, and can't make things up:
  - **Running late** moves the rest of the day back. Free time between stops is used up first: gaps shrink to 10–30 min. If the day would then run past its limit (30 min after the planned end, between 22:00 and 23:30), it drops the least-wanted stop: most 👎 votes, then optional extras, never meals first.
  - **Hungry now / It's raining** look up **real places on OpenStreetMap** (Nominatim structured search within ~1 km), keep only those **open now** (the `opening_hours` parser from Phase 3), and list vegetarian-friendly places first when someone in the group is vegetarian (Phase 4 quiz). You pick one, and code slots it in and re-times what follows.
  - Changes go through the Phase 4 suggestion pipeline: the owner's changes apply straight away, anyone else's become a suggestion for the owner. Votes carry over.
- **Exports:** a standards-compliant **.ics calendar file** (one event per stop, local "floating" times so they show at the traveller's local time; escaping and line folding per RFC 5545). Each day can also open as a **Google Maps route** (stops as waypoints).
- **Spending vs plan** on the Money tab: per person, per category, up to today. Only meaningful overspend is flagged (≥15%). Hotels and transport often aren't in the day plan, so they're shown but never flagged.
- **Offline:** a hand-written **service worker** (`public/sw.js`, no library):
  - pages you've opened are network-first with a saved fallback;
  - app code is cache-first;
  - OpenFreeMap tiles and fonts are cache-first, styles stale-while-revalidate;
  - it never touches `/api`, `/auth` or Supabase.

  **"Save for offline"** downloads the map tiles around every stop (zoom 10–14, at most 1,200 tiles, grouped per city for multi-city trips) so the map works with no signal.

**Why not PMTiles (as the roadmap first suggested)?** A PMTiles extract needs a server-side tool and storage per trip. Caching the same OpenFreeMap tiles through the service worker gives the same result for free, with no new service. Revisit if trips need very large areas.

**Evidence.**

- 23 new unit tests: time maths, which stop is now and next, late re-timing and dropping, inserting and swapping stops, .ics format, Google Maps URLs, tile maths cross-checked independently, spending vs plan.
- 4 new browser tests on desktop and mobile: trip mode, running late, hungry now, rain swap, calendar download, spending vs plan, and **reload while offline**.
- A real search near Nishiki Market at 12:40 listed a vegetarian restaurant open now first. Near Arashiyama, two art museums 7–9 minutes' walk away, both open.

**Consequences / next.**

- OpenStreetMap has no prices, so "cheaper dinners" can't be promised. The Money tab points to "Hungry now" instead.
- Many small places have no hours in OSM; they're listed after the known-open ones as "hours unknown".
- Not built from the original Phase 5 list: **camera translation of menus/signs** and a **voice guide**. They're follow-ups.
