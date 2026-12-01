# 0003 · Maps: MapLibre + OpenFreeMap

**Context.** Google Maps and Mapbox bill per map load. We need free maps with no usage cap.

**Decision.** MapLibre GL JS (open-source renderer) with OpenFreeMap tiles (OpenStreetMap data, no API key, no limits). We use the `liberty` style in light mode and `dark` in dark mode. The map is created only after `next-themes` knows the theme, so we never load two styles at once.

**Gotcha.** MapLibre 6 loads its Web Worker from a path relative to its own module, and Turbopack rewrites that path. The worker then fails to load and the map stays blank. Fix: `scripts/copy-maplibre-worker.mjs` (run on `postinstall`) copies the worker into `public/maplibre/`, and the app calls `maplibregl.setWorkerUrl()`.

**Consequences.** OpenFreeMap has no search or routing. Phase 1 adds those from OpenStreetMap services (Nominatim/Photon, OpenRouteService).
