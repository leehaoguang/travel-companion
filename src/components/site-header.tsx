import { Compass } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { UserMenu } from "@/components/auth/user-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b px-4">
      <Link href="/" className="flex items-center gap-2 font-semibold">
        <Compass className="size-5 text-primary" aria-hidden />
        Travel Companion
      </Link>
      <div className="flex items-center gap-1">
        <Link href="/explore" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Explore
        </Link>
        <ThemeToggle />
        <Suspense fallback={<div className="size-8" />}>
          <UserMenu />
        </Suspense>
      </div>
    </header>
  );
}
