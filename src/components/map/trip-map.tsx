"use client";

import type { FeatureCollection } from "geojson";
import * as maplibregl from "maplibre-gl";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { bounds, type LngLat } from "@/lib/geo/distance";
import { dayColor, type Itinerary } from "@/lib/itinerary/schema";

// OpenFreeMap: free OpenStreetMap vector tiles, no API key. https://openfreemap.org
export const MAP_STYLES = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;

// Served from /public (see scripts/copy-maplibre-worker.mjs) because bundlers break MapLibre's worker path.
maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

export const stopKey = (day: number, index: number) => `${day}-${index}`;

type Props = {
  itinerary?: Itinerary | null;
  /** null = show every day */
  activeDay?: number | null;
  /** key of the stop to zoom to (see stopKey) */
  focus?: string | null;
  onSelectStop?: (key: string) => void;
  /** extra padding when fitting the map, so stops aren't hidden behind an overlay panel */
  padLeft?: number;
  padTop?: number;
};

const DEFAULT_CENTER: LngLat = [103.8198, 1.3521];

export function TripMap({
  itinerary = null,
  activeDay = null,
  focus = null,
  onSelectStop,
  padLeft = 0,
  padTop = 0,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<Map<string, maplibregl.Marker>>(new Map());
  const currentStyle = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [styleVersion, setStyleVersion] = useState(0);
  const { resolvedTheme } = useTheme();
  const onSelect = useRef(onSelectStop);
  onSelect.current = onSelectStop;

  // next-themes only knows the theme after hydration; wait for it so we load one style, not two.
  const style = resolvedTheme ? (resolvedTheme === "dark" ? MAP_STYLES.dark : MAP_STYLES.light) : null;

  // Create the map once; swap basemap on theme change.
  useEffect(() => {
    if (!style || !container.current) return;
    if (map.current) {
      if (currentStyle.current !== style) map.current.setStyle(style);
      currentStyle.current = style;
      return;
    }
    const m = new maplibregl.Map({
      container: container.current,
      style,
      center: DEFAULT_CENTER,
      zoom: 2,
      attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    m.addControl(new maplibregl.GeolocateControl({ trackUserLocation: false }), "top-right");
    m.on("load", () => setReady(true));
    // Custom layers are wiped when the basemap style changes; bump a counter to redraw them.
    m.on("style.load", () => setStyleVersion((v) => v + 1));
    map.current = m;
    currentStyle.current = style;
  }, [style]);

  useEffect(
    () => () => {
      map.current?.remove();
      map.current = null;
    },
    [],
  );

  // Draw route lines + numbered markers for the itinerary.
  // biome-ignore lint/correctness/useExhaustiveDependencies: styleVersion forces a redraw after a basemap swap
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;

    const visibleDays = (itinerary?.days ?? []).filter((d) => activeDay === null || d.day === activeDay);

    // Lines: one LineString per day through its located stops, in order.
    const lines: FeatureCollection = {
      type: "FeatureCollection",
      features: visibleDays.flatMap((d) => {
        const coords = d.places.flatMap((p) => (p.coords ? [p.coords] : []));
        return coords.length > 1
          ? [
              {
                type: "Feature",
                properties: { color: dayColor(d.day) },
                geometry: { type: "LineString", coordinates: coords },
              },
            ]
          : [];
      }),
    };
    const src = m.getSource("route") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(lines);
    else if (m.isStyleLoaded()) {
      m.addSource("route", { type: "geojson", data: lines });
      m.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 3, "line-opacity": 0.75, "line-dasharray": [2, 1.5] },
      });
    }

    // Markers: rebuild (cheap for <100 stops).
    for (const mk of markers.current.values()) mk.remove();
    markers.current.clear();
    for (const d of visibleDays) {
      d.places.forEach((p, i) => {
        if (!p.coords) return;
        const key = stopKey(d.day, i);
        const el = document.createElement("button");
        el.type = "button";
        el.dataset.testid = "stop-marker";
        el.setAttribute("aria-label", `Day ${d.day}, stop ${i + 1}: ${p.name}`);
        el.textContent = String(i + 1);
        el.className = `trip-marker${p.coordsSource === "ai" ? " trip-marker--approx" : ""}`;
        el.style.setProperty("--marker-color", dayColor(d.day));
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          onSelect.current?.(key);
        });
        const popup = new maplibregl.Popup({ offset: 16, closeButton: false, maxWidth: "240px" }).setHTML(
          `<strong>${escapeHtml(p.name)}</strong><br/><span>Day ${d.day} · ${p.time}${p.coordsSource === "ai" ? " · approximate location" : ""}</span>`,
        );
        markers.current.set(key, new maplibregl.Marker({ element: el }).setLngLat(p.coords).setPopup(popup).addTo(m));
      });
    }

    // Fit the view to what's visible.
    const b = bounds(visibleDays.flatMap((d) => d.places.flatMap((p) => (p.coords ? [p.coords] : []))));
    if (b) {
      m.fitBounds(b, {
        padding: { top: 60 + padTop, bottom: 60, right: 60, left: 60 + padLeft },
        maxZoom: 15,
        duration: 800,
      });
    }
  }, [itinerary, activeDay, ready, styleVersion, padLeft, padTop]);

  // Zoom to a selected stop and open its popup.
  useEffect(() => {
    const m = map.current;
    const mk = focus ? markers.current.get(focus) : undefined;
    if (!m || !mk) return;
    m.flyTo({ center: mk.getLngLat(), zoom: Math.max(m.getZoom(), 15), duration: 700 });
    for (const other of markers.current.values()) if (other !== mk && other.getPopup()?.isOpen()) other.togglePopup();
    if (!mk.getPopup()?.isOpen()) mk.togglePopup();
  }, [focus]);

  return <div ref={container} data-testid="trip-map" className="size-full" />;
}

function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}
