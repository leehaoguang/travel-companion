import { cachedJson } from "./cache";

type Fetch = typeof fetch;

/**
 * Public holidays from Nager.Date (free, no key). Returns date → name, or null when the country
 * isn't covered (e.g. Taiwan, Malaysia, Thailand); we then say "holiday data unavailable".
 */
export async function holidaysFor(
  countryCode: string,
  years: number[],
  fetchImpl: Fetch = fetch,
): Promise<Map<string, string> | null> {
  const out = new Map<string, string>();
  let covered = false;
  for (const year of [...new Set(years)]) {
    const rows = await cachedJson(`hol:v1:${countryCode}:${year}`, 30 * 86400, async () => {
      const res = await fetchImpl(`https://date.nager.at/api/v3/PublicHolidays/${year}/${countryCode}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (res.status === 204 || res.status === 404) return null; // country not supported
      if (!res.ok) throw new Error(`Nager ${res.status}`);
      return (await res.json()) as Array<{ date: string; name: string; global?: boolean }>;
    });
    if (rows) {
      covered = true;
      for (const h of rows) if (h.global !== false) out.set(h.date, h.name);
    }
  }
  return covered ? out : null;
}
