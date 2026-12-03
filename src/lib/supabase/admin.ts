import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * SERVER ONLY. A database client with the secret key: it bypasses Row Level Security.
 * Used for exactly one thing: writing a public trip page AFTER the server has checked that the caller owns
 * the trip and the content passed moderation. Never import this from a "use client" file.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseEnv.url || !key) return null;
  return createClient<Database>(supabaseEnv.url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
