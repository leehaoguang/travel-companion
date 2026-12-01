import { CalendarCheck, Camera, Map as MapIcon, Users } from "lucide-react";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";

const features = [
  {
    icon: MapIcon,
    title: "Plan by chatting",
    text: "Describe the trip you want and see it laid out day by day on a map.",
  },
  { icon: Users, title: "Plan together", text: "Invite friends, vote on places and split the costs." },
  {
    icon: Camera,
    title: "A guide in your pocket",
    text: "Translate menus, find what's nearby, hear the story of a place.",
  },
  { icon: CalendarCheck, title: "Keep the memories", text: "Your trip becomes a journal you can share." },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-6 py-16 sm:py-24">
        <section className="max-w-2xl">
          <p className="text-sm font-medium text-primary">Your AI travel companion</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Plan the trip, enjoy the trip, remember the trip.
          </h1>
          <p className="mt-5 text-lg text-muted-foreground text-pretty">
            Tell it where you want to go and what you love. It builds a day-by-day plan on a map, travels with you, and
            turns it all into a memory afterwards. Free.
          </p>
          <div className="mt-8 flex gap-3">
            <Link href="/plan" className={buttonVariants({ size: "lg" })}>
              Start planning
            </Link>
            <Link href="/login" className={buttonVariants({ size: "lg", variant: "outline" })}>
              Sign in
            </Link>
          </div>
        </section>

        <section className="mt-20 grid gap-6 sm:grid-cols-2">
          {features.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border p-5">
              <Icon className="size-5 text-primary" aria-hidden />
              <h2 className="mt-3 font-medium">{title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </div>
          ))}
        </section>
      </main>
      <footer className="border-t px-6 py-6 text-center text-xs text-muted-foreground">
        Map data © OpenStreetMap contributors · Tiles by OpenFreeMap ·{" "}
        <Link href="/privacy" className="underline">
          Privacy
        </Link>
      </footer>
    </>
  );
}
