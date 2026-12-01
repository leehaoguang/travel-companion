"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { createClient } from "@/lib/supabase/client";

/** Where to land after sign-in: a safe same-site path from ?next=, else the planner. */
function callbackUrl() {
  const next = new URLSearchParams(window.location.search).get("next");
  const safe = next && /^\/(?![/\\])/.test(next) ? next : "/plan";
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(safe)}`;
}

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function google() {
    setBusy(true);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl() },
    });
    if (error) {
      toast.error(error.message);
      setBusy(false);
    }
  }

  async function magicLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await createClient().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: callbackUrl() },
    });
    setBusy(false);
    if (error) toast.error(error.message);
    else setSent(true);
  }

  if (sent) {
    return (
      <p className="mt-6 rounded-lg border p-4 text-sm">
        Check <strong>{email}</strong> for a sign-in link.
      </p>
    );
  }

  return (
    <div className="mt-6 flex flex-col gap-4">
      <Button size="lg" onClick={google} disabled={busy}>
        Continue with Google
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <Separator className="flex-1" /> or <Separator className="flex-1" />
      </div>
      <form onSubmit={magicLink} className="flex flex-col gap-2">
        <Input
          type="email"
          required
          placeholder="you@example.com"
          aria-label="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button type="submit" variant="outline" size="lg" disabled={busy}>
          Email me a sign-in link
        </Button>
      </form>
    </div>
  );
}
