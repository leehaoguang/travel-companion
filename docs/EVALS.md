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

### Run 4 (Phase 2, after the production timeout fix): **5 / 6**

A sixth case was added: the real request that timed out in production, _"taipei, 12 may-19may"_ (8 days). All cases now finish in 13–34 s (none near the limit), and every plan has **100% of places shown on the map**.

| Request                     | Result        | Time   | Verified on OpenStreetMap |
| --------------------------- | ------------- | ------ | ------------------------- |
| Tokyo, 5 days, $1,500       | ✅            | 26.8 s | 75%                       |
| Penang weekend with parents | ✅            | 21.6 s | 88%                       |
| Kyoto, 3 days, ¥40,000      | ✅            | 13.4 s | 75%                       |
| Singapore day with kids     | ✅            | 15.8 s | 80%                       |
| Paris on €300               | ✅            | 28.0 s | 73%                       |
| Taipei, 12–19 May (8 days)  | ❌ on-the-map | 34.0 s | 54% (threshold 60%)       |

**Why Taipei "failed" here but is fine live:** this eval machine is blocked by Photon, so every lookup goes through Nominatim at 1 request/second, and the new 20 s budget runs out on 40+ places (the rest fall back to the AI's estimates, as designed). The same request on the **live site verifies 23/24 places (96%)** in ~25 s. The budget is doing its job, trading a little precision for never timing out.

## Receipt reading (Phase 2): **3 / 3 passed**

`pnpm eval:receipts` sends synthetic receipt photos (`evals/fixtures/`) through the real `readReceipt()` pipeline (Gemini vision + structured output) and checks total, currency, date and merchant. Each receipt hides a trap:

| Receipt           | Trap                                                            | Read as                          | Time  |
| ----------------- | --------------------------------------------------------------- | -------------------------------- | ----- |
| Kyoto ramen       | subtotal ¥3,300, total ¥3,630, cash given ¥5,000, change ¥1,370 | **¥3,630**, JPY, 2026-11-28 ✅   | 3.1 s |
| Singapore seafood | 10% service charge + 9% GST added to the subtotal               | **S$269.54**, SGD, 2026-11-29 ✅ | 2.0 s |
| Paris café        | bill €43, then a €4 tip; €47 actually paid                      | **€47**, EUR, 2026-11-27 ✅      | 2.2 s |

## Reality checks (Phase 3): days passing **67% → 83%** after one Fix

`pnpm eval:health` runs plan → trip check → one **Fix** round for every failing day → check again, on trips chosen to hit real-world traps:

| Trip                    | Trap                                                        | Days OK before                                  | After one Fix                                                    |
| ----------------------- | ----------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------- |
| Taipei 17–20 May 2027   | Day 1 is a Monday (many museums close)                      | 3/4 (National Taiwan Museum closed Mondays)     | 3/4 (fixed D1; a night market now reached 30 min before opening) |
| Paris 4–6 May 2027      | Starts on a Tuesday (Louvre closed); 6 May is Ascension Day | 1/3 (Louvre closed; a bistro closing mid-lunch) | 2/3 (swapped in the Orangerie, also closed Tuesdays)             |
| Kyoto from 21 June 2027 | Rainy season, outdoor gardens                               | 3/3                                             | 3/3                                                              |
| Tokyo 10–11 Oct 2027    | Day trips to Nikko and Kamakura                             | 1/2 (day ran past 23:30)                        | 2/2                                                              |
| **Total**               |                                                             | **8/12 = 67%**                                  | **10/12 = 83%**                                                  |

How it got here (each run fixed what the previous one exposed):

1. **First run: 2/4 cases passed.** "Louvre → Café Marly: 53 min by taxi" turned out to be the wrong Café Marly (Marly-le-Roi, 17 km away); Tokyo → Nikko was costed as a 3-hour taxi; "typical" rain was treated as a problem; the Fix request had no facts.
2. **Fixes:** nearest-candidate matching within 8 km of the AI's estimate; train estimates for long legs; typical rain → tip; Fix request includes hours and travel times.
3. **Reflow:** the AI kept failing at clock maths (moved Nanzen-ji to 17:45 when told it closes at 17:00), so code now computes start times. "Late arrival" problems: **0** in the final run.

Remaining failure mode: the AI doesn't know which alternatives are open (Louvre → Orangerie, both closed Tuesdays). Next step: an opening-hours tool the AI can call while planning.

## Caveats

- Free models are non-deterministic; a single run is a sample, not a guarantee. Re-run a few times after big changes.
- These runs were made from a machine that Photon had temporarily blocked, so geocoding went through the slower Nominatim fallback. On Vercel, latency is lower.
- Checks are rule-based. An "LLM-as-judge" check for qualities like "would a local recommend this?" is a good next step.
