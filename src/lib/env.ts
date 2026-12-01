// Optional services: the app runs locally without any of them configured.
export const supabaseEnv = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
};
export const hasSupabase = Boolean(supabaseEnv.url && supabaseEnv.key);
