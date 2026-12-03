import { INTEREST_LABELS, INTERESTS, PACE_STOPS, type Pace, type Preferences } from "../group/preferences";

/**
 * Phase 6 · travel-style memory. Pure functions (no AI, no database): turn what someone did on past trips
 * into short, readable memories, and memories into the few lines the planner sees.
 *
 * Sources, strongest first:
 *  - "you":   notes the person typed ("I don't eat pork"). Never removed automatically.
 *  - "quiz":  their latest taste-quiz answers (Phase 4).
 *  - "vote":  stops they voted 👍 / 👎 (Phase 2).
 *  - "trip":  patterns across trips they saved.
 */
export type MemoryKind = "like" | "avoid" | "note";
export type MemorySource = "vote" | "quiz" | "trip" | "you";
export type Memory = { kind: MemoryKind; text: string; source: MemorySource; tripId?: string | null };

export type VoteSignal = {
  placeName: string;
  category: string;
  destination: string | null;
  value: 1 | -1;
  tripId: string;
  at: string;
};
export type QuizSignal = { prefs: Preferences; tripId: string; at: string };
export type TripSignal = { tripId: string; destination: string | null; days: number; categories: string[] };

const MAX_VOTE_MEMORIES = 30;
const CATEGORY_WORDS: Record<string, string> = {
  food: "food stops",
  sight: "sightseeing",
  nature: "nature",
  culture: "culture & museums",
  shopping: "shopping",
  nightlife: "nightlife",
  activity: "activities",
  relax: "relaxing",
};

const city = (d: string | null) => (d ? d.split(",")[0].trim() : null);

export function deriveMemories(input: { votes: VoteSignal[]; quiz: QuizSignal[]; trips: TripSignal[] }): Memory[] {
  const out: Memory[] = [];
  const add = (m: Memory) => {
    if (!out.some((o) => o.kind === m.kind && o.text === m.text)) out.push(m);
  };

  // Latest quiz answers win.
  const latest = [...input.quiz].sort((a, b) => b.at.localeCompare(a.at))[0];
  if (latest) {
    const { prefs, tripId } = latest;
    add({ kind: "note", text: paceText(prefs.pace), source: "quiz", tripId });
    for (const k of INTERESTS) {
      if (prefs.interests[k] === 2)
        add({ kind: "like", text: `Loves ${INTEREST_LABELS[k].toLowerCase()}`, source: "quiz", tripId });
      if (prefs.interests[k] === 0)
        add({ kind: "avoid", text: `Not into ${INTEREST_LABELS[k].toLowerCase()}`, source: "quiz", tripId });
    }
    for (const d of prefs.dealbreakers) {
      if (/^vegetarian$|^vegan$/i.test(d.trim()))
        add({ kind: "note", text: `Eats ${d.trim().toLowerCase()}`, source: "quiz", tripId });
      else add({ kind: "avoid", text: d.trim(), source: "quiz", tripId });
    }
  }

  // Votes: the newest first, one memory per place (the latest vote counts).
  const seen = new Set<string>();
  for (const v of [...input.votes].sort((a, b) => b.at.localeCompare(a.at))) {
    const key = v.placeName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > MAX_VOTE_MEMORIES) break;
    const where = [CATEGORY_WORDS[v.category] ? v.category : null, city(v.destination)].filter(Boolean).join(", ");
    add({
      kind: v.value > 0 ? "like" : "avoid",
      text: `${v.value > 0 ? "Liked" : "Voted against"} ${v.placeName}${where ? ` (${where})` : ""}`.slice(0, 200),
      source: "vote",
      tripId: v.tripId,
    });
  }

  // Patterns across saved trips (only once there are 2+ trips, so one trip doesn't define you).
  if (input.trips.length >= 2) {
    const counts = new Map<string, number>();
    let total = 0;
    for (const t of input.trips)
      for (const c of t.categories) {
        if (!CATEGORY_WORDS[c]) continue;
        counts.set(c, (counts.get(c) ?? 0) + 1);
        total++;
      }
    for (const [c, n] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 2)) {
      if (total && n / total >= 0.25) add({ kind: "like", text: `Often plans ${CATEGORY_WORDS[c]}`, source: "trip" });
    }
    const places = [...new Set(input.trips.map((t) => city(t.destination)).filter(Boolean))].slice(0, 6);
    if (places.length) add({ kind: "note", text: `Has planned trips to ${places.join(", ")}`, source: "trip" });
    if (!latest) {
      const avg =
        input.trips.reduce((s, t) => s + t.categories.length / Math.max(1, t.days), 0) /
        Math.max(1, input.trips.length);
      add({ kind: "note", text: `Usually plans about ${Math.round(avg)} stops a day`, source: "trip" });
    }
  }
  return out;
}

export function paceText(pace: Pace) {
  return `Prefers a ${pace} pace (about ${Math.round(PACE_STOPS[pace])} stops a day)`;
}

/** Notes the person types: tidy them, and work out whether they're a like, an avoid or a note. */
export function classifyNote(raw: string): Memory | null {
  const text = raw.replace(/\s+/g, " ").trim().slice(0, 200);
  if (text.length < 2) return null;
  const avoid = /\b(no|not|never|don't|dont|do not|hate|avoid|without|allergic|can't|cannot|dislike)\b/i.test(text);
  const like = /\b(love|like|enjoy|into|favourite|favorite|prefer)\b/i.test(text);
  return { kind: avoid ? "avoid" : like ? "like" : "note", text, source: "you" };
}

/**
 * What the planner sees. Always: the person's own notes, diet and pace (they matter for every trip).
 * Then the memories most related to this request (picked by embedding similarity), up to `max` lines.
 */
export function memoryPrompt(all: Memory[], relevant: Memory[], max = 12): string | null {
  const always = all.filter(
    (m) => m.source === "you" || (m.source === "quiz" && (m.kind !== "like" || m.text.startsWith("Loves"))),
  );
  const lines: Memory[] = [];
  for (const m of [...always, ...relevant, ...all.filter((x) => x.source === "trip")]) {
    if (lines.length >= max) break;
    if (!lines.some((l) => l.text === m.text)) lines.push(m);
  }
  if (!lines.length) return null;
  const label = { like: "Likes", avoid: "Avoid", note: "Note" } as const;
  // Pace is the preference models most often drift from, so it becomes an explicit rule, not just a note.
  const stops = lines.map((m) => m.text.match(/about (\d+) stops a day/)?.[1]).find(Boolean);
  return [
    "About this traveller (learned from their past trips; they can see and edit this on their Travel style page):",
    ...lines.map((m) => `- ${label[m.kind]}: ${m.text}${m.source === "you" ? " (they told us)" : ""}`),
    ...(stops
      ? [
          `Rule: unless the request asks for a different pace, plan about ${stops} stops a day (meals included): at least ${Math.max(2, Number(stops) - 1)} and at most ${Number(stops) + 1}.`,
        ]
      : []),
    "Personalise the plan with this unless the request says otherwise (their own words in the chat always win). " +
      "In your reply, say in a few words how you personalised it (e.g. 'kept it relaxed and vegetarian, as you prefer').",
  ].join("\n");
}

/** A one-glance summary for the Travel style page. */
export function styleSummary(all: Memory[]) {
  const pace = all.find((m) => m.text.startsWith("Prefers a "))?.text.match(/a (\w+) pace/)?.[1] ?? null;
  return {
    pace,
    loves: all.filter((m) => m.kind === "like" && m.source !== "vote").map((m) => m.text),
    avoids: all.filter((m) => m.kind === "avoid" && m.source !== "vote").map((m) => m.text),
    notes: all.filter((m) => m.kind === "note").map((m) => m.text),
    liked: all.filter((m) => m.source === "vote" && m.kind === "like").length,
    against: all.filter((m) => m.source === "vote" && m.kind === "avoid").length,
  };
}
