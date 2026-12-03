"use client";

import { BookOpen, Camera, Check, Copy, Globe, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { publishTrip, unpublishTrip } from "@/app/share/actions";
import { Button } from "@/components/ui/button";
import type { Itinerary } from "@/lib/itinerary/schema";
import { matchPhoto } from "@/lib/journal/facts";
import { readPhotoInfo, shrinkPhoto } from "@/lib/journal/photo-file";
import type { Journal } from "@/lib/journal/write";
import { createClient } from "@/lib/supabase/client";
import { JournalBody } from "./journal-body";
import { type PhotoRow, toPhoto } from "./types";

type Props = {
  tripId: string;
  itinerary: Itinerary;
  me: string;
  isOwner: boolean;
  travellers: number;
  initialJournal: Journal | null;
  initialPhotos: PhotoRow[];
  initialShareSlug: string | null;
  demo?: boolean;
};

const MAX_PHOTOS = 60;

/** Stops ticked off on the Today tab (stored on this device as indexes per day) → names per day. */
function doneTicks(tripId: string, it: Itinerary): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const d of it.days) {
    try {
      const idx: number[] = JSON.parse(localStorage.getItem(`tc:done:${tripId}:${d.day}`) ?? "[]");
      const names = idx.map((i) => d.places[i]?.name).filter((n): n is string => Boolean(n));
      if (names.length) out[String(d.day)] = names;
    } catch {
      // ignore
    }
  }
  return out;
}

/** Phase 6 · Journal tab: add photos, let the AI write the trip's story, and share a public page. */
export function JournalView({
  tripId,
  itinerary,
  me,
  isOwner,
  travellers,
  initialJournal,
  initialPhotos,
  initialShareSlug,
  demo = false,
}: Props) {
  const [journal, setJournal] = useState(initialJournal);
  const [photos, setPhotos] = useState(initialPhotos);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [writing, setWriting] = useState(false);
  const [upload, setUpload] = useState<{ done: number; total: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Private photos: short-lived signed links, readable only by trip members (Storage RLS).
  useEffect(() => {
    const missing = photos.filter((p) => !urls[p.path]).map((p) => p.path);
    if (demo || !missing.length) return;
    createClient()
      .storage.from("trip-photos")
      .createSignedUrls(missing, 3600)
      .then(({ data }) => {
        if (data)
          setUrls((u) => ({
            ...u,
            ...Object.fromEntries(data.flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : []))),
          }));
      });
  }, [photos, urls, demo]);

  async function write() {
    setWriting(true);
    try {
      const done = doneTicks(tripId, itinerary);
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(demo ? { itinerary, travellers, done } : { tripId, done }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.journal) throw new Error(body.error ?? "Couldn't write the journal. Please try again.");
      setJournal(body.journal);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't write the journal.");
    } finally {
      setWriting(false);
    }
  }

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files]
      .filter((f) => f.type.startsWith("image/"))
      .slice(0, Math.max(0, MAX_PHOTOS - photos.length));
    if (!list.length) return toast.error(`A trip can have up to ${MAX_PHOTOS} photos.`);
    const db = createClient();
    let placed = 0;
    setUpload({ done: 0, total: list.length });
    for (const [i, file] of list.entries()) {
      try {
        const info = await readPhotoInfo(file);
        const where = matchPhoto(info, itinerary);
        const { blob, width, height } = await shrinkPhoto(file);
        const path = `${tripId}/${crypto.randomUUID()}.jpg`;
        const up = await db.storage.from("trip-photos").upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw up.error;
        const { data, error } = await db
          .from("trip_photos")
          .insert({
            trip_id: tripId,
            path,
            // Camera wall-clock time, stored as-is (labelled UTC) so it reads back unchanged.
            taken_at: info.takenAt ? `${info.takenAt}:00Z` : null,
            lat: info.lat,
            lng: info.lng,
            day: where.day,
            place_name: where.placeName,
            width,
            height,
          })
          .select("id, path, user_id, taken_at, day, place_name")
          .single();
        if (error || !data) throw error;
        if (where.placeName) placed++;
        setPhotos((p) => [...p, toPhoto(data)]);
      } catch {
        toast.error(`Couldn't add ${file.name}`);
      }
      setUpload({ done: i + 1, total: list.length });
    }
    setUpload(null);
    toast.success(
      `Added ${list.length} photo${list.length === 1 ? "" : "s"}; ${placed} matched to a stop automatically.`,
    );
  }

  async function removePhoto(p: PhotoRow) {
    const db = createClient();
    await db.storage.from("trip-photos").remove([p.path]);
    await db.from("trip_photos").delete().eq("id", p.id);
    setPhotos((all) => all.filter((x) => x.id !== p.id));
  }

  const photosOf = (day: number | null) => photos.filter((p) => p.day === day);
  const unplaced = photos.filter((p) => p.day === null);

  return (
    <div className="flex flex-col gap-4 p-4 text-sm" data-testid="journal-view">
      <section>
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-medium">
            <Camera className="size-4" aria-hidden /> Photos · {photos.length}
          </h3>
          {!demo && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                data-testid="photo-input"
                onChange={(e) => {
                  addPhotos(e.target.files);
                  e.target.value = "";
                }}
              />
              <Button size="sm" variant="outline" disabled={!!upload} onClick={() => fileRef.current?.click()}>
                {upload ? <Loader2 className="animate-spin" /> : <Camera />}
                {upload ? `Adding ${upload.done + 1} of ${upload.total}…` : "Add photos"}
              </Button>
            </>
          )}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {demo
            ? "Sign in on a saved trip to add photos."
            : "Photos are placed on the right day and stop using the time and place stored in them. Only people on this trip can see them; they're never put on public pages."}
        </p>
        {unplaced.length > 0 && (
          <PhotoStrip photos={unplaced} urls={urls} me={me} isOwner={isOwner} onRemove={removePhoto} />
        )}
      </section>

      {!journal ? (
        <section className="rounded-xl border bg-primary/5 p-4">
          <h3 className="flex items-center gap-2 font-medium">
            <BookOpen className="size-4 text-primary" aria-hidden /> Your travel journal
          </h3>
          <p className="mt-1 text-muted-foreground">
            After the trip (or any time), the AI writes the story of your trip from the stops you visited, the
            group&apos;s favourites and your photos. It only uses what really happened in the app.
          </p>
          <Button className="mt-3" size="sm" onClick={write} disabled={writing} data-testid="write-journal">
            {writing ? <Loader2 className="animate-spin" /> : <BookOpen />} {writing ? "Writing…" : "Write our journal"}
          </Button>
        </section>
      ) : (
        <article className="flex flex-col gap-3" data-testid="journal">
          <JournalBody
            journal={journal}
            renderPhotos={(day) => (
              <PhotoStrip photos={photosOf(day)} urls={urls} me={me} isOwner={isOwner} onRemove={removePhoto} />
            )}
          />
          <Button size="sm" variant="ghost" className="self-start" onClick={write} disabled={writing}>
            {writing ? <Loader2 className="animate-spin" /> : <RefreshCw />} {writing ? "Rewriting…" : "Rewrite"}
          </Button>
        </article>
      )}

      {isOwner && !demo && <ShareCard tripId={tripId} hasJournal={!!journal} initialSlug={initialShareSlug} />}
    </div>
  );
}

function PhotoStrip({
  photos,
  urls,
  me,
  isOwner,
  onRemove,
}: {
  photos: PhotoRow[];
  urls: Record<string, string>;
  me: string;
  isOwner: boolean;
  onRemove: (p: PhotoRow) => void;
}) {
  if (!photos.length) return null;
  return (
    <ul className="mt-2 flex gap-2 overflow-x-auto pb-1">
      {photos.map((p) => (
        <li key={p.id} className="group relative shrink-0">
          {urls[p.path] ? (
            // biome-ignore lint/performance/noImgElement: private signed URL, not optimisable by next/image
            <img src={urls[p.path]} alt={p.placeName ?? "Trip photo"} className="size-24 rounded-md object-cover" />
          ) : (
            <div className="size-24 animate-pulse rounded-md bg-muted" />
          )}
          {p.placeName && (
            <span className="absolute inset-x-0 bottom-0 truncate rounded-b-md bg-black/55 px-1 text-[10px] text-white">
              {p.placeName}
            </span>
          )}
          {(p.userId === me || isOwner) && (
            <button
              type="button"
              aria-label="Remove photo"
              onClick={() => onRemove(p)}
              className="absolute top-1 right-1 hidden rounded bg-black/60 p-1 text-white group-hover:block"
            >
              <Trash2 className="size-3" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function ShareCard({
  tripId,
  hasJournal,
  initialSlug,
}: {
  tripId: string;
  hasJournal: boolean;
  initialSlug: string | null;
}) {
  const [slug, setSlug] = useState(initialSlug);
  const [withJournal, setWithJournal] = useState(true);
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const url = slug && typeof window !== "undefined" ? `${window.location.origin}/t/${slug}` : null;

  const publish = () =>
    start(async () => {
      const res = await publishTrip(tripId, hasJournal && withJournal);
      if (res.ok) {
        setSlug(res.slug);
        toast.success(slug ? "Public page updated" : "Your trip page is live");
      } else toast.error(res.error, { duration: 10000 });
    });

  return (
    <section className="rounded-xl border p-4" data-testid="share-card">
      <h3 className="flex items-center gap-2 font-medium">
        <Globe className="size-4" aria-hidden /> Public trip page
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Anyone with the link can see the plan{hasJournal ? " and journal" : ""}, and copy it to plan their own trip. It
        never shows names, votes, spending or photos. It&apos;s a copy: later changes appear only when you update it.
        Every page is checked automatically before it goes live.
      </p>
      {hasJournal && (
        <label className="mt-2 flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="accent-primary"
            checked={withJournal}
            onChange={(e) => setWithJournal(e.target.checked)}
          />
          Include the journal
        </label>
      )}
      {url ? (
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="min-w-0 truncate text-primary underline-offset-2 hover:underline"
              data-testid="share-link"
            >
              {url}
            </a>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Copy link"
              onClick={() => {
                navigator.clipboard?.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check /> : <Copy />}
            </Button>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={pending} onClick={publish}>
              {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />} Update public page
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await unpublishTrip(tripId);
                  if (res.ok) setSlug(null);
                  else toast.error(res.error ?? "Couldn't stop sharing.");
                })
              }
            >
              Stop sharing
            </Button>
          </div>
        </div>
      ) : (
        <Button className="mt-3" size="sm" disabled={pending} onClick={publish} data-testid="publish">
          {pending ? <Loader2 className="animate-spin" /> : <Globe />} {pending ? "Checking…" : "Share a public page"}
        </Button>
      )}
    </section>
  );
}
