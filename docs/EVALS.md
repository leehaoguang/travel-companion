# AI evals: is the planner actually good?

Unit tests prove the _code_ works. **Evals** score the _AI's output_: real requests go through the real pipeline (same model chain, prompt, tool, repair and geocoding as the live app), and every result is checked automatically.

- **Tool:** [promptfoo](https://promptfoo.dev) (open source, MIT)
- **Config:** [`evals/promptfooconfig.yaml`](../evals/promptfooconfig.yaml) · **pipeline adapter:** [`evals/provider.ts`](../evals/provider.ts)
- **Run:** `pnpm eval` (≈1–2 minutes, ≈24k tokens of free-tier quota) · **browse results:** `pnpm eval:view`
- Not run in CI: it spends real AI quota and depends on live services. Run it after changing the prompt, schema, model chain or geocoding.

## The 7 checks (per request)

| Check          | Passes when                                                            |
| -------------- | ---------------------------------------------------------------------- |
| made-a-plan    | the AI called `planItinerary`                                          |
| right-length   | number of days = what was asked ("a weekend" = 2)                      |
| sensible-pace  | every day has 2–7 stops (2–5 for "with my parents")                    |
| on-the-map     | ≥60% of places verified on OpenStreetMap **and** ≥90% shown on the map |
| times-in-order | each day's stops are in time order                                     |
| within-budget  | estimated activity spend ≤ 110% of the budget (in the trip's currency) |
| right-place    | the destination matches the requested city                             |
| latency        | the whole plan takes < 60 s                                            |

## Results

### Run 1: baseline: **3 / 5 passed**

| Request                                    | Failed check  | What was wrong                                                                                                                       |
| ------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 5 days in Tokyo, **$1,500**                | within-budget | Budget stored as **1,500 JPY** (≈ $10): the AI copied the number without converting currency, so the plan looked 900% over budget.   |
| Relaxed **weekend** in Penang with parents | on-the-map    | Only 50% verified: names like "Cheong Fatt Tze - The Blue Mansion" and "Kebaya Dining Room" don't match OpenStreetMap names exactly. |

**Fixes:** prompt + schema description now require converting the budget to the trip currency; geocoder tries simpler name variants; prompt asks for short map names without subtitles.

### Run 2: **4 / 5**

Tokyo and Penang's map check now pass. A new failure: _"a weekend"_ became **3 days**. **Fix:** explicit rule in the prompt ("a weekend" = 2 days, "a week" = 7).

### Run 3 (current): **5 / 5 passed**

| Request                                   | Result  | Time  | On the map                                            | Budget                                    |
| ----------------------------------------- | ------- | ----- | ----------------------------------------------------- | ----------------------------------------- |
| Tokyo, 5 days, budget in USD              | ✅ pass | 29.4s | 85% verified on OpenStreetMap, 100% shown on the map  | activities ≈ 20% of the 225000 JPY budget |
| Penang weekend with parents (gentle pace) | ✅ pass | 9.4s  | 71% verified on OpenStreetMap, 100% shown on the map  | no budget given                           |
| Kyoto, 3 days, budget in JPY              | ✅ pass | 10.3s | 100% verified on OpenStreetMap, 100% shown on the map | activities ≈ 24% of the 40000 JPY budget  |
| Singapore day with kids                   | ✅ pass | 9.5s  | 100% verified on OpenStreetMap, 100% shown on the map | no budget given                           |
| Paris on a tight budget                   | ✅ pass | 14.5s | 100% verified on OpenStreetMap, 100% shown on the map | activities ≈ 7% of the 300 EUR budget     |

## Caveats

- Free models are non-deterministic; a single run is a sample, not a guarantee. Re-run a few times after big changes.
- These runs were made from a machine that Photon had temporarily blocked, so geocoding went through the slower Nominatim fallback. On Vercel, latency is lower.
- Checks are rule-based. An "LLM-as-judge" check for qualities like "would a local recommend this?" is a good next step.
