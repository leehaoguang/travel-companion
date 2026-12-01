// MapLibre GL v6 loads its tile-parsing Web Worker from a URL relative to its own module.
// Bundlers (Turbopack) rewrite that path, so we serve the worker as a static file instead and
// point MapLibre at it with setWorkerUrl(). Runs on postinstall so it always matches the installed version.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve("maplibre-gl/package.json"));
mkdirSync("public/maplibre", { recursive: true });
copyFileSync(join(dist, "dist/maplibre-gl-worker.mjs"), "public/maplibre/maplibre-gl-worker.mjs");
console.log("copied maplibre-gl-worker.mjs -> public/maplibre/");
