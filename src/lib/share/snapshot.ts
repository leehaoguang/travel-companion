import type { Itinerary } from "../itinerary/schema";
import type { Journal } from "../journal/write";

/**
 * Phase 6 · what goes on a public trip page. A copy ("snapshot") of the plan, not the live trip, with anything
 * personal removed: database ids, who each stop was for, the group note (names), and contact details in text.
 * Votes, spending, members and photos are never included.
 */
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;

export function redact(text: string): string {
  return text.replace(EMAIL, "[removed]").replace(URL_RE, "[removed]").replace(PHONE, "[removed]");
}

export function publicSnapshot(it: Itinerary): Itinerary {
  return {
    ...it,
    title: redact(it.title),
    groupNote: null,
    tips: it.tips.map(redact),
    days: it.days.map((d) => ({
      ...d,
      title: redact(d.title),
      places: d.places.map(({ id: _id, forWhom: _forWhom, ...p }) => ({ ...p, note: redact(p.note) })),
    })),
  };
}

export function publicJournal(j: Journal): Journal {
  return {
    ...j,
    title: redact(j.title),
    intro: redact(j.intro),
    closing: redact(j.closing),
    days: j.days.map((d) => ({ ...d, entry: redact(d.entry) })),
    stats: { ...j.stats, spent: null },
  };
}

/** Every piece of text a visitor would read: what moderation checks. */
export function publicTexts(it: Itinerary, j: Journal | null): string[] {
  return [
    it.title,
    ...it.tips,
    ...it.days.flatMap((d) => [d.title, ...d.places.flatMap((p) => [p.name, p.note])]),
    ...(j ? [j.title, j.intro, j.closing, ...j.days.map((d) => d.entry)] : []),
  ].filter(Boolean);
}

/** Readable, unguessable link: "kyoto-with-friends-k3x9qa". */
export function slugFor(title: string, random = Math.random().toString(36).slice(2, 8).padEnd(6, "0")) {
  const base = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `${base || "trip"}-${random}`;
}
