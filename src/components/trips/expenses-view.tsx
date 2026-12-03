"use client";

import { ArrowRight, Camera, Loader2, Plus, Trash2 } from "lucide-react";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { addExpense, deleteExpense } from "@/app/trips/actions";
import { formatMoney } from "@/components/itinerary/itinerary-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Itinerary } from "@/lib/itinerary/schema";
import { balances, settleUp } from "@/lib/money/settle";
import { SPEND_LABELS, spendingVsPlan } from "@/lib/money/vs-plan";
import { Avatar } from "./people-view";
import type { Expense, Member } from "./types";

const CATEGORIES = ["food", "transport", "stay", "activity", "shopping", "other"] as const;
const COMMON = ["USD", "EUR", "GBP", "JPY", "SGD", "MYR", "THB", "KRW", "AUD", "IDR", "PHP", "CNY", "HKD", "INR"];

type Props = {
  tripId: string;
  currency: string;
  me: string;
  isOwner: boolean;
  members: Member[];
  expenses: Expense[];
  /** the plan, to compare spending against (Phase 5) */
  itinerary?: Itinerary;
  /** compare against the plan up to this day (today, during the trip); null = whole trip */
  throughDay?: number | null;
};

export function ExpensesView({
  tripId,
  currency,
  me,
  isOwner,
  members,
  expenses,
  itinerary,
  throughDay = null,
}: Props) {
  const [adding, setAdding] = useState(false);
  const name = (id: string) => members.find((m) => m.userId === id)?.name ?? "Former member";
  const total = expenses.reduce((s, e) => s + e.amountTrip, 0);
  const settle = useMemo(() => settleUp(expenses), [expenses]);
  const bal = useMemo(() => balances(expenses), [expenses]);

  return (
    <div className="space-y-5 text-sm" data-testid="expenses-view">
      <section className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-muted/60 p-3">
          <p className="text-xs text-muted-foreground">Group spent</p>
          <p className="text-lg font-semibold tabular-nums">{formatMoney(total, currency)}</p>
        </div>
        <div className="rounded-lg bg-muted/60 p-3">
          <p className="text-xs text-muted-foreground">Your balance</p>
          <p
            className={`text-lg font-semibold tabular-nums ${(bal.get(me) ?? 0) < 0 ? "text-amber-600" : "text-emerald-600"}`}
          >
            {(bal.get(me) ?? 0) >= 0 ? "+" : ""}
            {formatMoney(bal.get(me) ?? 0, currency)}
          </p>
        </div>
      </section>

      {itinerary && expenses.length > 0 && (
        <VsPlanCard vs={spendingVsPlan(itinerary, expenses, members.length, throughDay)} currency={currency} />
      )}

      <section>
        <h3 className="mb-2 font-medium">Settle up</h3>
        {settle.length === 0 ? (
          <p className="text-xs text-muted-foreground">Everyone is square. 🎉</p>
        ) : (
          <ul className="space-y-1.5" data-testid="settle-up">
            {settle.map((t) => (
              <li key={`${t.from}-${t.to}`} className="flex items-center gap-2 text-xs">
                <span className={t.from === me ? "font-semibold" : ""}>{name(t.from)}</span>
                <ArrowRight className="size-3 text-muted-foreground" />
                <span className={t.to === me ? "font-semibold" : ""}>{name(t.to)}</span>
                <span className="ml-auto font-medium tabular-nums">{formatMoney(t.amount, currency)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-muted-foreground">
          The fewest payments that even everyone out, in {currency}.
        </p>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-medium">Expenses</h3>
          {!adding && (
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
              <Plus /> Add
            </Button>
          )}
        </div>
        {adding && (
          <ExpenseForm
            tripId={tripId}
            tripCurrency={currency}
            me={me}
            members={members}
            onDone={() => setAdding(false)}
          />
        )}
        {expenses.length === 0 && !adding ? (
          <p className="text-xs text-muted-foreground">
            No expenses yet. Add one, or snap a receipt and let the AI fill it in.
          </p>
        ) : (
          <ul className="divide-y">
            {expenses.map((e) => (
              <ExpenseRow
                key={e.id}
                e={e}
                tripCurrency={currency}
                payer={members.find((m) => m.userId === e.paidBy)}
                splitNames={e.splitBetween.map(name)}
                canDelete={e.createdBy === me || isOwner}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ExpenseRow({
  e,
  tripCurrency,
  payer,
  splitNames,
  canDelete,
}: {
  e: Expense;
  tripCurrency: string;
  payer?: Member;
  splitNames: string[];
  canDelete: boolean;
}) {
  const [pending, start] = useTransition();
  return (
    <li className="flex items-start gap-3 py-2">
      {payer && <Avatar member={payer} size={24} />}
      <div className="min-w-0 flex-1">
        <p className="flex justify-between gap-2">
          <span className="truncate font-medium">{e.description}</span>
          <span className="shrink-0 tabular-nums">{formatMoney(e.amountTrip, tripCurrency)}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          {payer?.name ?? "Someone"} paid
          {e.currency !== tripCurrency && ` ${formatMoney(e.amount, e.currency)}`} ·{" "}
          {new Date(`${e.spentOn}T00:00:00`).toLocaleDateString("en", { day: "numeric", month: "short" })} · split{" "}
          {splitNames.length === 1 ? `with ${splitNames[0]}` : `${splitNames.length} ways`}
        </p>
      </div>
      {canDelete && (
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={`Delete ${e.description}`}
          disabled={pending}
          onClick={() =>
            confirm(`Delete "${e.description}"?`) &&
            start(async () => {
              const r = await deleteExpense(e.id);
              if (!r.ok) toast.error(r.error);
            })
          }
        >
          <Trash2 />
        </Button>
      )}
    </li>
  );
}

/** Shrink a phone photo before upload (faster, and well under the 4 MB limit). */
async function compress(file: File, maxSide = 1600): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.85));
}

function ExpenseForm({
  tripId,
  tripCurrency,
  me,
  members,
  onDone,
}: {
  tripId: string;
  tripCurrency: string;
  me: string;
  members: Member[];
  onDone: () => void;
}) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(tripCurrency);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("food");
  const [paidBy, setPaidBy] = useState(me);
  const [split, setSplit] = useState<string[]>(members.map((m) => m.userId));
  const [spentOn, setSpentOn] = useState(new Date().toISOString().slice(0, 10));
  const [scanning, setScanning] = useState(false);
  const [saving, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  const currencies = [...new Set([tripCurrency, ...COMMON, currency])];

  async function scan(f: File) {
    setScanning(true);
    try {
      const body = new FormData();
      body.append("image", await compress(f), "receipt.jpg");
      const res = await fetch("/api/receipt", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't read that receipt.");
      if (data.merchant) setDescription(data.merchant);
      if (data.total) setAmount(String(data.total));
      if (data.currency) setCurrency(data.currency);
      if (data.date) setSpentOn(data.date);
      if (data.category) setCategory(data.category);
      toast.success("Receipt read. Check the details, then save.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't read that receipt.");
    } finally {
      setScanning(false);
      if (file.current) file.current.value = "";
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await addExpense({
        tripId,
        description,
        category,
        amount: Number(amount),
        currency,
        paidBy,
        splitBetween: split,
        spentOn,
      });
      if (res.ok) onDone();
      else toast.error(res.error);
    });
  }

  return (
    <form onSubmit={save} className="mb-3 space-y-2 rounded-lg border p-3" data-testid="expense-form">
      <input
        ref={file}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && scan(e.target.files[0])}
      />
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="w-full"
        onClick={() => file.current?.click()}
        disabled={scanning}
      >
        {scanning ? <Loader2 className="animate-spin" /> : <Camera />}{" "}
        {scanning ? "Reading receipt…" : "Scan a receipt"}
      </Button>
      <Input
        required
        maxLength={120}
        placeholder="What was it? e.g. Ramen dinner"
        aria-label="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <div className="flex gap-2">
        <Input
          required
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          placeholder="Amount"
          aria-label="Amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <select
          aria-label="Currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          className="rounded-lg border bg-background px-2 text-sm"
        >
          {currencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <div className="flex gap-2">
        <select
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}
          className="flex-1 rounded-lg border bg-background px-2 py-1.5 text-sm"
        >
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <Input
          type="date"
          aria-label="Date"
          value={spentOn}
          onChange={(e) => setSpentOn(e.target.value)}
          className="flex-1"
        />
      </div>
      <label className="flex items-center gap-2 text-xs">
        Paid by
        <select
          aria-label="Paid by"
          value={paidBy}
          onChange={(e) => setPaidBy(e.target.value)}
          className="flex-1 rounded-lg border bg-background px-2 py-1.5 text-sm"
        >
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.userId === me ? `${m.name} (you)` : m.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="text-xs">
        <legend className="mb-1">Split between</legend>
        <div className="flex flex-wrap gap-1.5">
          {members.map((m) => {
            const on = split.includes(m.userId);
            return (
              <button
                key={m.userId}
                type="button"
                aria-pressed={on}
                onClick={() => setSplit((s) => (on ? s.filter((x) => x !== m.userId) : [...s, m.userId]))}
                className={`rounded-full border px-2.5 py-1 ${on ? "border-transparent bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                {m.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={saving || split.length === 0}>
          {saving && <Loader2 className="animate-spin" />} Save expense
        </Button>
      </div>
      {currency !== tripCurrency && (
        <p className="text-[11px] text-muted-foreground">
          Converted to {tripCurrency} with today&apos;s European Central Bank rate.
        </p>
      )}
    </form>
  );
}

function VsPlanCard({ vs, currency }: { vs: ReturnType<typeof spendingVsPlan>; currency: string }) {
  const max = Math.max(1, ...vs.rows.map((r) => Math.max(r.planned, r.spent)));
  return (
    <section aria-label="Spending vs plan" data-testid="vs-plan">
      <h3 className="mb-1 font-medium">Spending vs plan</h3>
      <p className="mb-2 text-xs text-muted-foreground">
        Per person{vs.throughDay ? `, up to day ${vs.throughDay}` : ", whole trip"}:{" "}
        <strong className="text-foreground tabular-nums">{formatMoney(vs.spent, currency)}</strong> spent of{" "}
        {formatMoney(vs.planned, currency)} planned
      </p>
      <ul className="space-y-1.5">
        {vs.rows.map((r) => (
          <li key={r.category} className="text-xs">
            <div className="flex justify-between">
              <span>{SPEND_LABELS[r.category]}</span>
              <span className={`tabular-nums ${r.overPct !== null && r.overPct >= 15 ? "text-amber-600" : ""}`}>
                {formatMoney(r.spent, currency)} / {r.planned ? formatMoney(r.planned, currency) : "not planned"}
              </span>
            </div>
            <div className="relative mt-0.5 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="absolute h-full rounded-full bg-muted-foreground/30"
                style={{ width: `${(r.planned / max) * 100}%` }}
              />
              <div
                className={`absolute h-full rounded-full ${r.planned && r.spent > r.planned * 1.15 ? "bg-amber-500" : "bg-primary"}`}
                style={{ width: `${(r.spent / max) * 100}%`, opacity: 0.85 }}
              />
            </div>
          </li>
        ))}
      </ul>
      {vs.notes.map((n) => (
        <p key={n} className="mt-2 rounded-md bg-muted/60 p-2 text-xs">
          {n}
        </p>
      ))}
    </section>
  );
}
