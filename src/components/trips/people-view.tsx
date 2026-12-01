"use client";

import { Check, Copy, Link2, LogOut, UserMinus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createInvite, removeMember } from "@/app/trips/actions";
import { Button } from "@/components/ui/button";
import type { Member } from "./types";

export function Avatar({ member, online, size = 28 }: { member: Member; online?: boolean; size?: number }) {
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }} title={member.name}>
      {member.avatarUrl ? (
        // biome-ignore lint/performance/noImgElement: small external avatar
        <img src={member.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-full rounded-full border" />
      ) : (
        <span className="flex size-full items-center justify-center rounded-full border bg-muted text-[11px] font-semibold">
          {member.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      {online !== undefined && (
        <span
          className={`absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-background ${online ? "bg-emerald-500" : "bg-muted-foreground/40"}`}
          role="img"
          aria-label={online ? "online" : "offline"}
        />
      )}
    </span>
  );
}

type Props = {
  tripId: string;
  me: string;
  isOwner: boolean;
  members: Member[];
  online: Set<string>;
  onLeft: () => void;
};

export function PeopleView({ tripId, me, isOwner, members, online, onLeft }: Props) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  function invite() {
    start(async () => {
      const res = await createInvite(tripId);
      if (!res.ok) return void toast.error(res.error);
      setLink(res.data);
      await navigator.clipboard?.writeText(res.data).then(
        () => setCopied(true),
        () => {},
      );
    });
  }

  function remove(m: Member) {
    const leaving = m.userId === me;
    if (!confirm(leaving ? "Leave this trip?" : `Remove ${m.name} from this trip?`)) return;
    start(async () => {
      const res = await removeMember(tripId, m.userId);
      if (!res.ok) return void toast.error(res.error);
      if (leaving) onLeft();
    });
  }

  return (
    <div className="space-y-5 text-sm">
      <section>
        <h3 className="mb-2 font-medium">Travellers ({members.length})</h3>
        <ul className="space-y-2">
          {members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3">
              <Avatar member={m} online={online.has(m.userId)} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {m.name}
                  {m.userId === me && <span className="text-muted-foreground"> (you)</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {m.role === "owner" ? "Owner" : "Can vote & add expenses"}
                  {online.has(m.userId) ? " · here now" : ""}
                </span>
              </span>
              {m.role !== "owner" && (isOwner || m.userId === me) && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={m.userId === me ? "Leave trip" : `Remove ${m.name}`}
                  onClick={() => remove(m)}
                  disabled={pending}
                >
                  {m.userId === me ? <LogOut /> : <UserMinus />}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isOwner && (
        <section className="rounded-lg border p-3">
          <h3 className="flex items-center gap-2 font-medium">
            <Link2 className="size-4" /> Invite friends
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Anyone with the link can join after signing in. Links expire after 14 days.
          </p>
          {link ? (
            <div className="mt-3 flex gap-2">
              <input
                readOnly
                value={link}
                aria-label="Invite link"
                className="min-w-0 flex-1 rounded-md border bg-muted px-2 py-1 text-xs"
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true))}
              >
                {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          ) : (
            <Button size="sm" className="mt-3" onClick={invite} disabled={pending}>
              Create invite link
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
