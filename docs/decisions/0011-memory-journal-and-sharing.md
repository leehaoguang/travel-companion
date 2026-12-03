# 0011 · Memory, journal and public pages: learned in code, written by AI from facts, published as moderated copies

**Context.** Phase 6 of the [roadmap](../ROADMAP.md): plans that feel personal from the first message, a travel journal after the trip, and trip pages people can share and copy. Each one is a classic AI risk:

- memory can be creepy or wrong;
- a journal can make things up;
- public pages can leak private data or host abuse.

**Decision.**

- **Travel-style memory is learned by code, not by the AI** (`src/lib/memory/learn.ts`, pure functions). Short, readable lines come from what the person did:
  - their latest taste-quiz answers (pace, loves, "not into", diet, dealbreakers);
  - the stops they voted 👍 / 👎;
  - patterns across 2+ saved trips;
  - notes they type ("I don't eat pork").

  Each memory gets an **embedding** (Gemini `gemini-embedding-2`, 768 numbers, free tier) stored with **pgvector** in Postgres. For each request the planner gets:
  - always: their own notes, diet and pace;
  - plus the memories **most similar to this request** (cosine similarity, `match_memories`).

  The remembered pace becomes an explicit rule, because models drift from soft preferences. The person's own words in the chat always win.
- **Transparent and in the person's control.**
  - A **Travel style** page shows everything learned and where it came from (quiz, vote, trips, "you told us").
  - Any line can be forgotten, and a forgotten learned line isn't re-learned.
  - Memory can be switched off, which deletes it all, or turned off for one chat (the "Personalised" chip).
  - Row Level Security makes memories private to their owner: travel companions never see them, and they never reach public pages.
- **Search your trips by meaning:** every trip is embedded from its title, days and stops, so "street food" finds the trip with the night market (`search_trips`). If the AI key is missing, it falls back to word matching.
- **The journal: code gathers facts, the AI only writes** (`src/lib/journal/`).
  - Code works out which stops were visited (the Today tab's ticks; otherwise all planned stops), the group's favourites (net 👍), distances, spending per person, and where each photo belongs (by its GPS within 400 m of a stop, else by its time).
  - The AI gets only those facts, with rules against inventing anything. Code then checks the result: each day's highlight must be one of that day's stops, or it's replaced.
  - Long answers are trimmed instead of failing.
- **Photos** are resized in the browser before upload; re-drawing strips the hidden GPS data from the file. They live in a **private Storage bucket** readable only by trip members (Storage RLS), are shown through short-lived signed links, and are never published.
- **Public pages are moderated snapshots, not the live trip** (`src/lib/share/`).
  - Publishing copies the plan (and optionally the journal) and removes:
    - ids and who each stop was for;
    - the group note (names);
    - contact details in any text;
    - spending.
  - An AI check (structured output, permissive for normal travel) runs first, and **fails closed**.
  - Only the server can write a page (the `service_role` secret key, used in this one place). Not even the owner can write one directly, so moderation can't be skipped. The owner can take it down at any time.
- **Copy a trip:** a signed-in visitor copies a page into their own trips (without dates). One copy per person is counted (`trip_copies`), so the number can't be inflated.
- **Found by search engines and good when shared:**
  - the public page is rendered on the server;
  - it has `TouristTrip` structured data (JSON-LD), a canonical URL and Open Graph / Twitter tags;
  - a generated **link-preview image** draws the route from real coordinates (`next/og`);
  - `sitemap.xml` lists every public trip, and `robots.txt` keeps private areas out;
  - an **Explore** page lists shared trips.

**Evidence.**

- `pnpm eval:memory`, real AI: **13/13** on the final run.
  - **Memory:** the same request planned without and with a traveller's memory. Style fit went from 40–80% to **100%** (pace, avoided categories, no early starts, more of what they love, diet checked by an AI judge). When the person asks for a different pace, their words win.
  - **Journal:** an AI judge finds **no unsupported claims**, and skipped stops are never described as visited.
  - **Moderation:** 8/8. It allows shooting ranges, casinos, bars, honest bad reviews, a war museum and a red-light-district history walk. It blocks advertising, insults about a named person, buying drugs and hate.
- After the pace rule was added, memory passed 17 of 18 repeated runs. One miss was a packed-pace foodie getting 33% food stops against a 35% target.
- The evals found and fixed real problems:
  - the AI ignored "relaxed pace" until it became a rule;
  - an example title in the prompt leaked into journals;
  - "group favourite" appeared on solo trips;
  - titles that listed every stop overflowed the schema.
- A new **security test** (`supabase/tests/memory_sharing_rls.sql`, rolled back) checks memories, journals, photo rows **and files**, public pages, copy counts and trip search for an owner, a member, a stranger and a logged-out visitor. It found a real bug before launch: the server key had no permission to write public pages.
- 14 new unit tests and 3 new browser tests (desktop + mobile): journal from ticked stops, public page with structured data, Explore / sitemap / robots.

**Consequences / next.**

- Memory starts empty for new users. It needs a saved trip, a vote or a quiz answer (or a typed note) before plans personalise.
- Moderation uses the free AI model chain. If every model is busy, publishing waits rather than going out unchecked.
- Public pages show no photos. People's faces and homes are private by default; opt-in photo sharing with image moderation is a follow-up.
- The trip-search similarity thresholds (0.45, and within 0.12 of the best match) were set from a handful of trips. Re-tune them as real data grows.
