import { Itinerary } from "@/lib/itinerary/schema";

export type Member = { userId: string; role: "owner" | "editor"; name: string; avatarUrl: string | null };

export type Expense = {
  id: string;
  description: string;
  category: string;
  amount: number;
  currency: string;
  amountTrip: number;
  paidBy: string;
  splitBetween: string[];
  spentOn: string;
  createdBy: string;
};

export type Vote = { placeId: string; userId: string; value: 1 | -1 };

/** Database row (snake_case) → app shape. Used for the first load and for Realtime events. */
export function toExpense(r: Record<string, unknown>): Expense {
  return {
    id: String(r.id),
    description: String(r.description),
    category: String(r.category),
    amount: Number(r.amount),
    currency: String(r.currency),
    amountTrip: Number(r.amount_trip),
    paidBy: String(r.paid_by),
    splitBetween: (r.split_between as string[]) ?? [],
    spentOn: String(r.spent_on),
    createdBy: String(r.created_by),
  };
}

export function toVote(r: Record<string, unknown>): Vote {
  return { placeId: String(r.place_id), userId: String(r.user_id), value: Number(r.value) === -1 ? -1 : 1 };
}

export type Proposal = {
  id: string;
  createdBy: string;
  instruction: string | null;
  itinerary: Itinerary;
  fairnessBefore: number | null;
  fairnessAfter: number | null;
  status: "pending" | "applied" | "dismissed";
  createdAt: string;
};

/** Database row → Proposal, or null if the stored plan doesn't match the itinerary shape. */
export function toProposal(r: Record<string, unknown>): Proposal | null {
  const it = Itinerary.safeParse(r.itinerary);
  if (!it.success) return null;
  const status = String(r.status);
  return {
    id: String(r.id),
    createdBy: String(r.created_by),
    instruction: (r.instruction as string | null) ?? null,
    itinerary: it.data,
    fairnessBefore: r.fairness_before == null ? null : Number(r.fairness_before),
    fairnessAfter: r.fairness_after == null ? null : Number(r.fairness_after),
    status: status === "applied" || status === "dismissed" ? status : "pending",
    createdAt: String(r.created_at),
  };
}

/** Database row (with joined profile) → Member. Shared by the server page and the browser (Realtime reloads). */
export function toMember(r: {
  user_id: string;
  role: string;
  profiles: { display_name: string | null; avatar_url: string | null } | null;
}): Member {
  return {
    userId: r.user_id,
    role: r.role === "owner" ? "owner" : "editor",
    name: r.profiles?.display_name || "Traveller",
    avatarUrl: r.profiles?.avatar_url ?? null,
  };
}

/** Phase 6: a trip photo (file in the private "trip-photos" bucket). */
export type PhotoRow = {
  id: string;
  path: string;
  userId: string;
  takenAt: string | null;
  day: number | null;
  placeName: string | null;
};

export function toPhoto(r: {
  id: string;
  path: string;
  user_id: string;
  taken_at: string | null;
  day: number | null;
  place_name: string | null;
}): PhotoRow {
  return { id: r.id, path: r.path, userId: r.user_id, takenAt: r.taken_at, day: r.day, placeName: r.place_name };
}
