"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/auth/FieldError";
import type { Player } from "@/lib/types";
import type { LeagueMember } from "../settingsApi";

// Linking a member to a player (#332), under their row in League settings >
// Members: pick one of the league's players and Link. The player takes the
// account's name. Players linked to someone else aren't offered; players whose
// account left (hidden) are, marked, since they're who a rejoining member was.
// A refusal (the player made at join has matches) shows under the field.

export const linkButton = (userId: string) => `[data-link-for="${CSS.escape(userId)}"]`;

/** What the member's row says about their player. */
export const playerDetail = (member: LeagueMember) => (member.player ? `Plays as ${member.player.name}` : "No player");

export function PlayerLinkPanel({
  member,
  members,
  players,
  error,
  busy,
  onLink,
  onCancel,
}: {
  member: LeagueMember;
  members: LeagueMember[];
  /** The league's players, or null while they load. */
  players: Player[] | null;
  error: string | null;
  busy: boolean;
  onLink: (player: Player) => void;
  onCancel: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<number | "">(member.player?.id ?? "");
  const errorId = `link-error-${member.userId}`;

  const offered = useMemo(() => {
    const taken = new Set(members.flatMap((m) => (m.userId !== member.userId && m.player ? [m.player.id] : [])));
    return (players ?? [])
      .filter((p) => !taken.has(p.id))
      .map((p) => (p.hidden ? { ...p, name: `${p.name} (left the league)`, hidden: undefined } : p));
  }, [members, member.userId, players]);

  useEffect(() => field.current?.focus(), [players]);
  useEffect(() => {
    if (error) field.current?.focus();
  }, [error]);

  // The player as stored, without the "(left the league)" shown in the list.
  const target = players?.find((p) => p.id === picked && offered.some((o) => o.id === p.id));
  const link = () => {
    if (busy || !target) return;
    if (target.id === member.player?.id) onCancel();
    else onLink(target);
  };

  return (
    <form
      aria-label={`Link a player to ${member.name}`}
      onSubmit={(event) => {
        event.preventDefault();
        link();
      }}
      onKeyDown={(event) => {
        // The open player list closes on its own Escape first.
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.stopPropagation();
          onCancel();
        }
      }}
      className="flex w-full flex-col gap-2 rounded-lg bg-muted px-3 py-3 text-sm"
    >
      <p className="font-medium">{member.name}&apos;s player</p>
      {players === null ? (
        <p className="text-muted-foreground">Loading players…</p>
      ) : (
        <PlayerSearchSelect
          ref={field}
          players={offered}
          value={picked}
          onChange={setPicked}
          className="max-w-sm"
          ariaLabel={`${member.name}'s player`}
        />
      )}
      <FieldError id={errorId} message={error} />
      <p className="text-muted-foreground">
        The player takes the name {member.name}. The player made when they joined is removed if it has no matches.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" aria-disabled={busy || !target || undefined} aria-describedby={error ? errorId : undefined} className="max-lg:h-11">
          {busy ? "Linking…" : "Link"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} className="max-lg:h-11">
          Cancel
        </Button>
      </div>
    </form>
  );
}
