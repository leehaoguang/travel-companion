/**
 * Who owes whom. All amounts are already in the trip's currency.
 *
 * 1. Balance per person = what they paid − their share of everything they were part of.
 *    (Positive = the group owes them; negative = they owe the group.)
 * 2. Settle with as few payments as possible: repeatedly match the person who is owed the most with
 *    the person who owes the most. This greedy approach needs at most (people − 1) payments.
 *    Shares are computed in cents so rounding never leaves 1 cent unaccounted for.
 */
export type ExpenseForSettle = { amountTrip: number; paidBy: string; splitBetween: string[] };
export type Transfer = { from: string; to: string; amount: number };

export function balances(expenses: ExpenseForSettle[]): Map<string, number> {
  const cents = new Map<string, number>();
  const add = (id: string, c: number) => cents.set(id, (cents.get(id) ?? 0) + c);
  for (const e of expenses) {
    const total = Math.round(e.amountTrip * 100);
    const people = [...new Set(e.splitBetween)].sort();
    if (people.length === 0 || total <= 0) continue;
    add(e.paidBy, total);
    const base = Math.floor(total / people.length);
    let remainder = total - base * people.length; // first few people absorb the leftover cents
    for (const p of people) {
      add(p, -(base + (remainder > 0 ? 1 : 0)));
      if (remainder > 0) remainder--;
    }
  }
  return new Map([...cents].map(([id, c]) => [id, c / 100]));
}

export function settleUp(expenses: ExpenseForSettle[]): Transfer[] {
  const bal = [...balances(expenses)].map(([id, amt]) => ({ id, c: Math.round(amt * 100) }));
  const creditors = bal.filter((b) => b.c > 0).sort((a, b) => b.c - a.c || a.id.localeCompare(b.id));
  const debtors = bal.filter((b) => b.c < 0).sort((a, b) => a.c - b.c || a.id.localeCompare(b.id));
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < creditors.length && j < debtors.length) {
    const pay = Math.min(creditors[i].c, -debtors[j].c);
    if (pay > 0) out.push({ from: debtors[j].id, to: creditors[i].id, amount: pay / 100 });
    creditors[i].c -= pay;
    debtors[j].c += pay;
    if (creditors[i].c === 0) i++;
    if (debtors[j].c === 0) j++;
  }
  return out;
}
