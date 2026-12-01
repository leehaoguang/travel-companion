import type { LngLat } from "../geo/distance";
import { cachedJson } from "./cache";
import type { Weather } from "./schema";

type Fetch = typeof fetch;
const FORECAST_DAYS = 15;

/**
 * Weather for each trip date from Open-Meteo (free, no key):
 * - within ~15 days → the real forecast (chance of rain, min/max temperature)
 * - further out    → what's typical: the same dates over the last 3 years (ERA5 archive), as
 *                    "share of rainy days" and average temperatures
 */
export async function weatherForDates(
  center: LngLat,
  dates: string[],
  { now = new Date(), fetchImpl = fetch }: { now?: Date; fetchImpl?: Fetch } = {},
): Promise<Map<string, Weather>> {
  const out = new Map<string, Weather>();
  if (dates.length === 0) return out;
  const today = now.toISOString().slice(0, 10);
  const horizon = addDays(today, FORECAST_DAYS);
  const near = dates.filter((d) => d >= today && d <= horizon);
  const far = dates.filter((d) => d > horizon);
  const [lng, lat] = center.map((n) => n.toFixed(2));

  if (near.length) {
    const json = await cachedJson(`wx:f:${lat},${lng}:${near[0]}:${near.at(-1)}`, 3 * 3600, async () => {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&timezone=auto` +
        `&daily=precipitation_probability_max,temperature_2m_max,temperature_2m_min&start_date=${near[0]}&end_date=${near.at(-1)}`;
      return getJson<Daily>(url, fetchImpl);
    }).catch(() => null);
    json?.daily.time.forEach((d, i) => {
      out.set(d, {
        source: "forecast",
        rainChance: json.daily.precipitation_probability_max?.[i] ?? 0,
        tempMin: Math.round(json.daily.temperature_2m_min[i]),
        tempMax: Math.round(json.daily.temperature_2m_max[i]),
      });
    });
  }

  if (far.length) {
    const years = [1, 2, 3].map((back) => Number(today.slice(0, 4)) - back);
    const samples = new Map<string, { rainy: number; n: number; min: number; max: number }>();
    await Promise.all(
      years.map(async (y) => {
        const s = shiftYear(far[0], y);
        const e = shiftYear(far.at(-1) as string, y);
        const json = await cachedJson(`wx:a:${lat},${lng}:${s}:${e}`, 30 * 86400, async () => {
          const url =
            `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}&timezone=auto` +
            `&daily=precipitation_sum,temperature_2m_max,temperature_2m_min&start_date=${s}&end_date=${e}`;
          return getJson<Daily>(url, fetchImpl);
        }).catch(() => null);
        json?.daily.time.forEach((d, i) => {
          const key = d.slice(5); // MM-DD
          const cur = samples.get(key) ?? { rainy: 0, n: 0, min: 0, max: 0 };
          cur.n++;
          if ((json.daily.precipitation_sum?.[i] ?? 0) >= 1) cur.rainy++;
          cur.min += json.daily.temperature_2m_min[i];
          cur.max += json.daily.temperature_2m_max[i];
          samples.set(key, cur);
        });
      }),
    );
    for (const d of far) {
      const s = samples.get(d.slice(5));
      if (s?.n) {
        out.set(d, {
          source: "typical",
          rainChance: Math.round((100 * s.rainy) / s.n),
          tempMin: Math.round(s.min / s.n),
          tempMax: Math.round(s.max / s.n),
        });
      }
    }
  }
  return out;
}

type Daily = {
  daily: {
    time: string[];
    precipitation_probability_max?: number[];
    precipitation_sum?: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
  };
};

async function getJson<T>(url: string, fetchImpl: Fetch): Promise<T> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  return (await res.json()) as T;
}

export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function shiftYear(date: string, year: number) {
  const md = date.slice(5) === "02-29" ? "02-28" : date.slice(5);
  return `${year}-${md}`;
}
