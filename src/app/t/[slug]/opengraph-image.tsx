import { ImageResponse } from "next/og";
import { dayColor, type Itinerary } from "@/lib/itinerary/schema";
import { getPublicTrip } from "@/lib/share/public";

/**
 * Phase 6 · the picture shown when a trip link is pasted into WhatsApp, Slack, X, LinkedIn…
 * Generated on demand: title, destination, and the route drawn from the stops' real coordinates.
 */
export const alt = "Trip itinerary";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return tripCard((await getPublicTrip(slug))?.itinerary ?? null);
}

export function tripCard(it: Itinerary | null) {
  const days = it?.days ?? [];

  // Fit every stop into a 460×460 box (simple equirectangular projection; fine at city scale).
  const pts = days.flatMap((d) => d.places.flatMap((p) => (p.coords ? [{ day: d.day, c: p.coords }] : [])));
  const lngs = pts.map((p) => p.c[0]);
  const lats = pts.map((p) => p.c[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...lngs), Math.max(...lngs), Math.min(...lats), Math.max(...lats)];
  const span = Math.max(maxX - minX, maxY - minY, 0.01);
  const xy = (c: [number, number]) => [30 + ((c[0] - minX) / span) * 400, 430 - ((c[1] - minY) / span) * 400];

  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#f8fafc", fontFamily: "sans-serif" }}>
      <div
        style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, width: 700 }}
      >
        <div style={{ display: "flex", fontSize: 28, color: "#0f766e", fontWeight: 600 }}>Travel Companion</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 30, color: "#475569" }}>{it?.destination ?? ""}</div>
          <div
            style={{ display: "flex", fontSize: 64, fontWeight: 700, color: "#0f172a", lineHeight: 1.1, marginTop: 8 }}
          >
            {(it?.title ?? "A trip plan").slice(0, 60)}
          </div>
          <div style={{ display: "flex", fontSize: 28, color: "#475569", marginTop: 20 }}>
            {it ? `${days.length} days · ${pts.length} stops · copy it and make it yours` : ""}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 500 }}>
        {pts.length > 0 && (
          <svg width="460" height="460" viewBox="0 0 460 460" role="img" aria-label="Route">
            <rect x="0" y="0" width="460" height="460" rx="32" fill="#e2e8f0" />
            {days.map((d) => {
              const line = pts
                .filter((p) => p.day === d.day)
                .map((p) => xy(p.c).join(","))
                .join(" ");
              return (
                <polyline
                  key={d.day}
                  points={line}
                  fill="none"
                  stroke={dayColor(d.day)}
                  strokeWidth="6"
                  strokeLinejoin="round"
                />
              );
            })}
            {pts.map((p) => {
              const [x, y] = xy(p.c);
              return (
                <circle
                  key={`${p.day}-${x}-${y}`}
                  cx={x}
                  cy={y}
                  r="11"
                  fill={dayColor(p.day)}
                  stroke="#fff"
                  strokeWidth="4"
                />
              );
            })}
          </svg>
        )}
      </div>
    </div>,
    size,
  );
}
