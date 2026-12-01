import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { joinTrip } from "@/app/trips/actions";
import { SiteHeader } from "@/components/site-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "You're invited" };

export default function JoinPage({ params, searchParams }: PageProps<"/join/[token]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-16">
        <Suspense fallback={<p className="text-sm text-muted-foreground">Checking your invite…</p>}>
          <Invite params={params} searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

type Preview = { tripId: string; title: string; destination: string | null; invitedBy: string; valid: boolean };

async function Invite({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  const valid = z.uuid().safeParse(token).success;
  const supabase = await createClient();
  const { data } = valid ? await supabase.rpc("invite_preview", { p_token: token }) : { data: null };
  const invite = data as Preview | null;

  if (!invite?.valid) {
    return (
      <div>
        <h1 className="text-2xl font-semibold">This invite has expired</h1>
        <p className="mt-2 text-sm text-muted-foreground">Ask the trip owner for a new link.</p>
      </div>
    );
  }

  const user = await getCurrentUser();
  return (
    <div>
      <p className="text-sm font-medium text-primary">You&apos;re invited</p>
      <h1 className="mt-2 text-2xl font-semibold">{invite.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {invite.destination} · invited by {invite.invitedBy}
      </p>
      <p className="mt-6 text-sm">
        Join to see the plan on the map, vote on places, and share expenses with the group.
      </p>
      {error && <p className="mt-4 text-sm text-destructive">That didn&apos;t work. The link may have just expired.</p>}
      {user ? (
        <form action={joinTrip.bind(null, token)} className="mt-6">
          <Button size="lg" type="submit" className="w-full">
            Join trip
          </Button>
        </form>
      ) : (
        <Link
          href={`/login?next=${encodeURIComponent(`/join/${token}`)}`}
          className={buttonVariants({ size: "lg", className: "mt-6 w-full" })}
        >
          Sign in to join
        </Link>
      )}
    </div>
  );
}
