# 0005 · The AI plans by calling a tool with a strict schema

**Context.** Phase 1 needs the AI's plan as _data_ (places, times, costs) so we can draw it on a map, save it and check it, not as prose the UI has to guess at.

**Decision.**

- One tool, **`planItinerary`**, whose input schema _is_ the itinerary (`src/lib/itinerary/schema.ts`, Zod). The model always sends the **complete** itinerary, including for small edits. That's simpler and more reliable than a set of patch tools (add/remove/move), and the free models handle it well.
- The tool's `execute` adds verified coordinates (see [0006](0006-geocoding-chain.md)) and returns the full itinerary to the **UI**. `toModelOutput` returns only a short **summary** to the **model** (counts, unverified places, budget). This keeps context small and stops the model repeating the plan in chat.
- `stopWhen: isStepCount(4)`: plan → read summary → reply, with room for one self-correction.
- **`repairToolCall`** (`src/lib/ai/repair.ts`) fixes near-miss calls deterministically (junk-prefixed keys, missing title/tips/budget, `9:00` → `09:00`, clamping). We chose deterministic repair over the SDK's "ask a model to fix it" example because it's instant, free, and testable. If the repaired call still fails the schema, the model retries as usual.
- The model also gives `approxLat/approxLng` for each place. That's the last fallback when OpenStreetMap can't verify a place, shown as _approximate_ and only if it's within 80 km of the destination.

**Saving.** `save_trip(jsonb)` / `get_trip(uuid)` are `SECURITY INVOKER` Postgres functions: atomic inserts, JSON in/out, and Row Level Security still applies. A SQL test in a rolled-back transaction (two fake users) checks the round trip and the isolation. It also revealed missing table grants, fixed in `…_table_grants.sql`.

**Consequences.** One schema drives the AI form, the UI, the database and the evals. Regenerating a whole itinerary for small edits costs more output tokens than a patch would; acceptable for trips of ≤10 days. Revisit if trips get longer.
