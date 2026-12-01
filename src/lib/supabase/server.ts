import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { hasSupabase, supabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(supabaseEnv.url, supabaseEnv.key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(toSet) {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component: cookies are read-only there. The proxy refreshes sessions.
        }
      },
    },
  });
}

/** The signed-in user's id and email, or null. Safe to call when Supabase isn't configured. */
export async function getCurrentUser() {
  if (!hasSupabase) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  if (!c?.sub) return null;
  const meta = (c.user_metadata ?? {}) as { full_name?: string; avatar_url?: string };
  return { id: c.sub, email: c.email as string | undefined, name: meta.full_name, avatarUrl: meta.avatar_url };
}
