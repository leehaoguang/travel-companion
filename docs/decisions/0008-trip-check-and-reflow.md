# 0008 · Reality-check every plan; let code do the timing

**Context.** A chat answer can't be trusted to work in reality: places closed that weekday, impossible travel between stops, rain. Phase 3 makes the app _check_ its own plans. It's the main reason to use this instead of asking ChatGPT or Google (see [ROADMAP](../ROADMAP.md)).

**Decision.**

- **A separate check step** (`/api/check` → `checkItinerary()`), run by the browser after each plan, rather than inside the AI tool call. The plan appears as fast as before; the check follows a second or two later and re-runs whenever the plan changes (e.g. after Fix).
- **Open data only, all optional, all cached:** opening hours from OpenStreetMap (one Nominatim `lookup` request for up to 50 places, which also respects its 1 req/s policy; Overpass servers were unreachable in testing), OSRM for walking/driving legs, Open-Meteo for forecast or 3-year typical weather, Nager.Date for holidays. 12 s overall budget; each source degrades to "unknown".
- **Never guess:** missing hours are shown as unknown and counted ("hours known for 6 of 15 stops"); rides are labelled _estimated_.
- **Severity:** ❌ error = closed, or >60 min late; ⚠ warning = partly closed, 15–60 min late, ≥60% forecast rain outdoors, day past 23:30; ℹ info = holidays, typical-season rain. A day "looks good" with no errors or warnings.
- **Reflow in code:** after every plan, stops that can't be reached in time are moved later (rounded to 5 min), never earlier, never reordered. The model chooses _what_; code computes _when_.
- **Fix this day** sends the AI the day's problems plus the facts (hours, travel times) and asks it to change only that day.

**Evidence.** `pnpm eval:health` (4 tricky trips): days passing **67% → 83%** after one Fix; "late arrival" problems eliminated by reflow. Unit tests cover parsing, every check, every-service-down, train estimates and reflow.

**Consequences / next.** The AI still can't see which alternatives are open, so it may swap a closed museum for another closed one. A planned improvement is to give the AI an `openingHours(place, date)` tool so it can check before choosing. Hours coverage depends on OpenStreetMap; contributing data upstream helps everyone.
