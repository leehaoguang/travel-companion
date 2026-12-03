import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { hasSupabase } from "@/lib/env";
import { getCurrentUser } from "@/lib/supabase/server";

export async function UserMenu() {
  if (!hasSupabase) return null;
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Link href="/login" className={buttonVariants({ variant: "outline", size: "sm" })}>
        Sign in
      </Link>
    );
  }
  const label = user.name ?? user.email ?? "Account";
  return (
    <form action="/auth/signout" method="post" className="flex items-center gap-2">
      <Link href="/trips" className={buttonVariants({ variant: "ghost", size: "sm" })}>
        My trips
      </Link>
      <Link href="/style" className={`${buttonVariants({ variant: "ghost", size: "sm" })} hidden sm:inline-flex`}>
        My style
      </Link>
      {user.avatarUrl ? (
        // biome-ignore lint/performance/noImgElement: tiny external avatar, no optimisation needed
        <img src={user.avatarUrl} alt="" className="size-7 rounded-full" referrerPolicy="no-referrer" />
      ) : null}
      <span className="hidden max-w-40 truncate text-sm sm:inline" title={label}>
        {label}
      </span>
      <button type="submit" className={buttonVariants({ variant: "ghost", size: "sm" })}>
        Sign out
      </button>
    </form>
  );
}
