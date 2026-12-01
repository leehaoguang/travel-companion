// Post-deploy smoke test: cheap HTTP checks against a deployed URL (no AI calls, no quota).
// Usage: node scripts/smoke-live.mjs https://trip-companion-ai.vercel.app
// Born from a real incident: a stale Vercel build cache shipped CSS without the map-marker styles.
const base = (process.argv[2] || process.env.SMOKE_URL || "").replace(/\/$/, "");
if (!base) {
  console.error("usage: node scripts/smoke-live.mjs <base-url>");
  process.exit(2);
}

const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? "✓" : "✗"} ${msg}`);
  if (!ok) failures.push(msg);
};
const get = async (path) => {
  const res = await fetch(base + path, { redirect: "manual", headers: { "User-Agent": "travel-companion-smoke" } });
  return { status: res.status, text: await res.text() };
};

for (const path of ["/", "/plan", "/login", "/privacy", "/manifest.webmanifest", "/maplibre/maplibre-gl-worker.mjs"]) {
  const { status } = await get(path);
  check(status === 200, `${path} → ${status}`);
}

const plan = await get("/plan");
const cssFiles = [...new Set(plan.text.match(/\/_next\/static\/[^"']+\.css/g) ?? [])];
check(cssFiles.length > 0, `/plan links ${cssFiles.length} stylesheet(s)`);
let css = "";
for (const f of cssFiles) css += (await get(f)).text;
for (const selector of [".trip-marker", ".trip-marker--approx", ".maplibregl-ctrl-group"]) {
  check(css.includes(selector), `CSS contains ${selector}`);
}

const trips = await get("/trips");
check([200, 307, 308].includes(trips.status), `/trips responds (${trips.status}); signed-out users are sent to /login`);

if (failures.length) {
  console.error(`\n${failures.length} smoke check(s) failed`);
  process.exit(1);
}
console.log("\nall smoke checks passed");
