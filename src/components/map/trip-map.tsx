"use client";

import * as maplibregl from "maplibre-gl";
import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";

// OpenFreeMap: free OpenStreetMap vector tiles, no API key. https://openfreemap.org
const STYLES = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;

// Served from /public (see scripts/copy-maplibre-worker.mjs) because bundlers break MapLibre's worker path.
maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

export function TripMap({ center = [103.8198, 1.3521], zoom = 2 }: { center?: [number, number]; zoom?: number }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const currentStyle = useRef<string | null>(null);
  const { resolvedTheme } = useTheme();
  // next-themes only knows the theme after hydration; wait for it so we load one style, not two.
  const style = resolvedTheme ? (resolvedTheme === "dark" ? STYLES.dark : STYLES.light) : null;

  useEffect(() => {
    if (!style || !container.current) return;
    if (map.current) {
      // Theme changed after the map exists: swap the basemap.
      if (currentStyle.current !== style) map.current.setStyle(style);
      currentStyle.current = style;
      return;
    }
    const m = new maplibregl.Map({
      container: container.current,
      style,
      center,
      zoom,
      attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    m.addControl(new maplibregl.GeolocateControl({ trackUserLocation: false }), "top-right");
    map.current = m;
    currentStyle.current = style;
  }, [style, center, zoom]);

  // Tear down only on unmount.
  useEffect(
    () => () => {
      map.current?.remove();
      map.current = null;
    },
    [],
  );

  return <div ref={container} data-testid="trip-map" className="size-full" />;
}
