# 0006 · Geocoding with a free provider chain

**Context.** AI-written coordinates can be hundreds of metres off, or invented. We want every pin verified against OpenStreetMap, for free and without an API key, from serverless functions.

**What we learned the hard way.** The public Photon server rate-limits bursts. During development it first returned errors for parallel lookups, then refused connections from the dev machine entirely. An early version also **cached those errors as "not found"** for 30 days. Nominatim works but allows only **1 request per second** and also refuses bursts.

**Decision** (`src/lib/geo/geocode.ts`):

1. **Cache first**: Upstash Redis + in-memory, 30 days, versioned keys (`geo:v3:`). Only genuine answers are cached, **never errors**.
2. **Photon** (fast) with location bias toward the destination. Any error opens a **5-minute circuit breaker** so we stop hammering it.
3. **Nominatim** as fallback through a **queue that spaces requests 1.1 s apart**, with a bounded viewbox around the destination and an identifying User-Agent, per its usage policy.
4. **Name variants** only when the full name finds nothing: drop subtitles ("X - The Blue Mansion" → "X") and generic suffixes ("Kebaya Dining Room" → "Kebaya").
5. **80 km sanity check** on every result, and on the AI's own estimate (the final fallback, shown as _approximate_).
6. Max **2 concurrent** lookups per itinerary.

**Consequences.** Itineraries always render, even with both geocoders down. When Photon is unavailable, cold lookups are slower (≈1 s per uncached place). The cache makes repeat destinations fast. If traffic grows, the next step is a keyed free tier (e.g. Geoapify/LocationIQ) as another link in the chain, or self-hosting Photon.
