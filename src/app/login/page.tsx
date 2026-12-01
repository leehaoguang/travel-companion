import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { SiteHeader } from "@/components/site-header";
import { hasSupabase } from "@/lib/env";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-16">
        <h1 className="text-2xl font-semibold">Sign in</h1>
        <p className="mt-1 text-sm text-muted-foreground">Save your trips and plan with friends.</p>
        {hasSupabase ? (
          <LoginForm />
        ) : (
          <p className="mt-6 rounded-lg border p-4 text-sm text-muted-foreground">
            Sign-in isn&apos;t configured on this server yet.
          </p>
        )}
      </main>
    </>
  );
}
