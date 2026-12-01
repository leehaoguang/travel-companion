import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = { title: "Privacy" };

const REPO = "https://github.com/leehaoguang/travel-companion";

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-12 text-sm leading-relaxed [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc">
        <h1 className="text-2xl font-semibold">Privacy</h1>
        <p className="mt-2 text-muted-foreground">Last updated 1 December 2026</p>

        <p className="mt-6">
          Travel Companion is a free, open-source personal project. It collects as little as possible and never sells
          data. This page explains exactly what is stored and who processes it.
        </p>

        <h2>What we store</h2>
        <ul>
          <li>
            <strong>Your account</strong> (only if you sign in): your email address, and from Google your name and
            profile picture.
          </li>
          <li>
            <strong>Your trips</strong> (from upcoming versions): trips you choose to save. Only you can see them.
          </li>
        </ul>

        <h2>What happens to chat messages</h2>
        <p>
          Messages you type are sent to an AI model to generate a reply: Google Gemini, or, if it is busy, a free model
          via OpenRouter. Free AI services may use prompts to improve their products, so please{" "}
          <strong>don&apos;t share sensitive personal information</strong> in the chat. To debug the app, messages and
          replies are also recorded in our AI tracing tool (Langfuse).
        </p>

        <h2>Services we use</h2>
        <ul>
          <li>Supabase: database and sign-in (servers in Singapore)</li>
          <li>Google: &quot;Sign in with Google&quot; and the Gemini AI model</li>
          <li>OpenRouter: backup AI models</li>
          <li>Vercel: hosting</li>
          <li>Upstash: counting messages to prevent abuse (no message content)</li>
          <li>PostHog: anonymous usage statistics (pages visited)</li>
          <li>Sentry: error reports so bugs can be fixed</li>
          <li>Langfuse: AI request tracing</li>
          <li>OpenFreeMap: map images (your browser loads map tiles from it)</li>
        </ul>

        <h2>Your choices</h2>
        <p>
          You can use the planner without signing in. To delete your account and everything linked to it, open an issue
          on the{" "}
          <a className="text-primary underline" href={`${REPO}/issues`}>
            project&apos;s GitHub page
          </a>{" "}
          and it will be removed.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about privacy: please use the{" "}
          <a className="text-primary underline" href={`${REPO}/issues`}>
            GitHub issues page
          </a>
          .
        </p>
      </main>
    </>
  );
}
