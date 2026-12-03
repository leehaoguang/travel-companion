import { Star } from "lucide-react";
import type { Journal } from "@/lib/journal/write";

/** The journal itself; also used on the public trip page (without photos). */
export function JournalBody({
  journal,
  renderPhotos,
}: {
  journal: Journal;
  renderPhotos?: (day: number) => React.ReactNode;
}) {
  const s = journal.stats;
  return (
    <>
      <h3 className="text-lg font-semibold leading-snug">{journal.title}</h3>
      <ul className="flex flex-wrap gap-1.5 text-xs text-muted-foreground" data-testid="journal-stats">
        <li className="rounded-full border px-2 py-0.5">{s.days} days</li>
        <li className="rounded-full border px-2 py-0.5">{s.stops} stops</li>
        {s.km > 0 && <li className="rounded-full border px-2 py-0.5">~{s.km} km between stops</li>}
        {s.photos > 0 && <li className="rounded-full border px-2 py-0.5">{s.photos} photos</li>}
        {s.spent ? (
          <li className="rounded-full border px-2 py-0.5">
            ~{Math.round(s.spent).toLocaleString()} {s.currency} each
          </li>
        ) : null}
      </ul>
      <p className="leading-relaxed">{journal.intro}</p>
      {journal.days.map((d) => (
        <section key={d.day} className="border-l-2 border-primary/30 pl-3">
          <h4 className="font-medium">
            Day {d.day}
            {d.date && (
              <span className="ml-1 font-normal text-muted-foreground">
                ·{" "}
                {new Date(`${d.date}T00:00:00Z`).toLocaleDateString("en", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                })}
              </span>
            )}
          </h4>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-primary">
            <Star className="size-3" aria-hidden /> Highlight: {d.highlight}
          </p>
          <p className="mt-1 leading-relaxed">{d.entry}</p>
          {renderPhotos?.(d.day)}
        </section>
      ))}
      <p className="leading-relaxed italic">{journal.closing}</p>
    </>
  );
}
