"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { classifyNote } from "@/lib/memory/learn";
import { insertMemories, loadMemories, memoryEnabled, syncMemories } from "@/lib/memory/sync";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** For the planner's "Personalised" chip. Also refreshes what we've learned (cheap: only new memories are embedded). */
export async function memoryStatus(): Promise<{ count: number; enabled: boolean } | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const db = await createClient();
  const enabled = await memoryEnabled(db, user.id);
  if (enabled) await syncMemories(db, user.id).catch(() => {});
  const { count } = await db
    .from("travel_memories")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("dismissed", false);
  return { count: count ?? 0, enabled };
}

/** "Remember this": a note the person types, e.g. "I don't eat pork". */
export async function addNote(text: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Please sign in." };
  const note = classifyNote(z.string().max(300).parse(text));
  if (!note) return { ok: false, error: "Write a few words first." };
  const db = await createClient();
  const existing = await loadMemories(db, user.id);
  if (existing.filter((m) => m.source === "you").length >= 30)
    return { ok: false, error: "You can keep up to 30 notes. Remove one first." };
  await insertMemories(db, [note]);
  revalidatePath("/style");
  return { ok: true };
}

/** Forget one memory. Your own notes are deleted; learned ones are marked "forgotten" so they aren't re-learned. */
export async function forgetMemory(id: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Please sign in." };
  const db = await createClient();
  const memoryId = z.uuid().parse(id);
  const { data } = await db.from("travel_memories").select("source").eq("id", memoryId).maybeSingle();
  const { error } =
    data?.source === "you"
      ? await db.from("travel_memories").delete().eq("id", memoryId)
      : await db.from("travel_memories").update({ dismissed: true }).eq("id", memoryId);
  revalidatePath("/style");
  return error ? { ok: false, error: "Couldn't remove that." } : { ok: true };
}

/** Turn memory on/off. Turning it off also deletes everything learned (your typed notes too). */
export async function setMemoryEnabled(enabled: boolean): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Please sign in." };
  const db = await createClient();
  const { error } = await db.from("profiles").update({ memory_enabled: enabled }).eq("id", user.id);
  if (error) return { ok: false, error: "Couldn't change that." };
  if (!enabled) await db.from("travel_memories").delete().eq("user_id", user.id);
  else await syncMemories(db, user.id).catch(() => {});
  revalidatePath("/style");
  return { ok: true };
}
