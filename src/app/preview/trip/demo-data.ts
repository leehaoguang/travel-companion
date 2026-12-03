import type { Expense, Member, Vote } from "@/components/trips/types";
import type { Preferences } from "@/lib/group/preferences";
import type { Itinerary } from "@/lib/itinerary/schema";
import type { Journal } from "@/lib/journal/write";
import type { Memory } from "@/lib/memory/learn";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const pid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const DEMO_MEMBERS: Member[] = [
  { userId: A, role: "owner", name: "Haoguang", avatarUrl: null },
  { userId: B, role: "editor", name: "Mei", avatarUrl: null },
  { userId: C, role: "editor", name: "Arjun", avatarUrl: null },
];

const place = (
  n: number,
  name: string,
  category: Itinerary["days"][number]["places"][number]["category"],
  time: string,
  cost: number,
  coords: [number, number],
  note: string,
) => ({
  id: pid(n),
  name,
  category,
  time,
  durationMinutes: 90,
  estCost: cost,
  note,
  approxLng: coords[0],
  approxLat: coords[1],
  coords,
  coordsSource: "osm" as const,
  osmId: null,
});

export const DEMO_ITINERARY: Itinerary = {
  title: "Kyoto with friends",
  destination: "Kyoto, Japan",
  currency: "JPY",
  budgetTotal: 60000,
  startDate: "2027-05-17",
  countryCode: "JP",
  tips: ["Get an ICOCA card for buses and trains.", "Temples open early; go before 9am to beat the crowds."],
  center: [135.768, 35.011],
  stats: { places: 6, located: 6, approximate: 0, estTotal: 8100 },
  days: [
    {
      day: 1,
      title: "Golden temples & market snacks",
      places: [
        place(
          1,
          "Kinkaku-ji",
          "sight",
          "09:00",
          500,
          [135.7292, 35.0394],
          "The Golden Pavilion, best in morning light.",
        ),
        place(
          2,
          "Nishiki Market",
          "food",
          "12:00",
          2500,
          [135.7656, 35.005],
          "Graze on skewers, tamagoyaki and matcha.",
        ),
        place(
          3,
          "Pontocho Alley",
          "culture",
          "18:00",
          3000,
          [135.7712, 35.0062],
          "Lantern-lit lane for dinner by the river.",
        ),
      ],
    },
    {
      day: 2,
      title: "Bamboo & shrines",
      places: [
        place(4, "Arashiyama Bamboo Grove", "nature", "08:30", 0, [135.6719, 35.017], "Go early for quiet paths."),
        place(5, "Tenryu-ji", "sight", "10:30", 500, [135.6738, 35.0158], "Zen garden with mountain views."),
        place(6, "Fushimi Inari Taisha", "culture", "15:00", 0, [135.7727, 34.9671], "Thousands of red torii gates."),
      ],
    },
  ],
};

export const DEMO_VOTES: Vote[] = [
  { placeId: pid(1), userId: B, value: 1 },
  { placeId: pid(1), userId: C, value: 1 },
  { placeId: pid(3), userId: C, value: -1 },
  { placeId: pid(6), userId: B, value: 1 },
];

export const DEMO_EXPENSES: Expense[] = [
  {
    id: "e1",
    description: "Menya Itto Ramen",
    category: "food",
    amount: 3630,
    currency: "JPY",
    amountTrip: 3630,
    paidBy: A,
    splitBetween: [A, B, C],
    spentOn: "2026-11-28",
    createdBy: A,
  },
  {
    id: "e2",
    description: "Airbnb, 2 nights",
    category: "stay",
    amount: 240,
    currency: "USD",
    amountTrip: 38314,
    paidBy: B,
    splitBetween: [A, B, C],
    spentOn: "2026-11-27",
    createdBy: B,
  },
  {
    id: "e3",
    description: "Train to Arashiyama",
    category: "transport",
    amount: 720,
    currency: "JPY",
    amountTrip: 720,
    paidBy: C,
    splitBetween: [B, C],
    spentOn: "2026-11-29",
    createdBy: C,
  },
];

/** Phase 4 sample tastes: Mei loves food & nightlife (vegetarian, tight budget); Arjun loves nature & culture. */
export const DEMO_PREFS: { userId: string; prefs: Preferences }[] = [
  {
    userId: B,
    prefs: {
      pace: "relaxed",
      dailyBudget: 3000,
      interests: { food: 2, culture: 1, nature: 0, nightlife: 2, shopping: 1, activity: 0, relax: 1 },
      dealbreakers: ["Vegetarian"],
    },
  },
  {
    userId: C,
    prefs: {
      pace: "balanced",
      dailyBudget: null,
      interests: { food: 1, culture: 2, nature: 2, nightlife: 0, shopping: 0, activity: 1, relax: 1 },
      dealbreakers: ["No early starts"],
    },
  },
];

/** Phase 6: a journal as the AI wrote it for the demo trip (used by the public-page preview and tests). */
export const DEMO_JOURNAL: Journal = {
  title: "Golden temples, market snacks and a thousand gates",
  intro:
    "Three of us spent two days in Kyoto, from the Golden Pavilion to the lantern-lit lanes by the river. These are the moments we want to remember.",
  days: [
    {
      day: 1,
      date: "2027-05-17",
      title: "Golden temples & market snacks",
      stops: ["Kinkaku-ji", "Nishiki Market", "Pontocho Alley"],
      km: 5.6,
      highlight: "Nishiki Market",
      entry:
        "We began at Kinkaku-ji in the morning light. Nishiki Market became the group favourite, grazing on skewers, tamagoyaki and matcha. We finished in Pontocho Alley, walking the lantern-lit lane to dinner by the river.",
    },
    {
      day: 2,
      date: "2027-05-18",
      title: "Bamboo & shrines",
      stops: ["Arashiyama Bamboo Grove", "Tenryu-ji", "Fushimi Inari Taisha"],
      km: 10.7,
      highlight: "Fushimi Inari Taisha",
      entry:
        "We went early to the Arashiyama Bamboo Grove for quiet paths, then sat with the Zen garden and mountain views at Tenryu-ji. The day ended under thousands of red torii gates at Fushimi Inari Taisha.",
    },
  ],
  closing: "Two days, six stops and plenty of steps. Kyoto, we'll be back.",
  stats: { days: 2, stops: 6, km: 16.3, photos: 0, spent: 12000, currency: "JPY" },
  writtenAt: "2027-05-19T09:00:00.000Z",
};

/** Phase 6: what the planner might have learned about a traveller (Travel style page preview). */
export const DEMO_MEMORIES: Memory[] = [
  { kind: "note", text: "Prefers a relaxed pace (about 3 stops a day)", source: "quiz" },
  { kind: "note", text: "Eats vegetarian", source: "quiz" },
  { kind: "like", text: "Loves food", source: "quiz" },
  { kind: "like", text: "Loves culture & sights", source: "quiz" },
  { kind: "avoid", text: "Not into nightlife", source: "quiz" },
  { kind: "avoid", text: "No early starts", source: "you" },
  { kind: "like", text: "Liked Nishiki Market (food, Kyoto)", source: "vote" },
  { kind: "like", text: "Liked Fushimi Inari Taisha (sight, Kyoto)", source: "vote" },
  { kind: "avoid", text: "Voted against Kyoto Tower (sight, Kyoto)", source: "vote" },
  { kind: "like", text: "Often plans food stops", source: "trip" },
  { kind: "note", text: "Has planned trips to Kyoto, Taipei", source: "trip" },
];
