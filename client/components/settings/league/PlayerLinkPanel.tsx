"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/auth/FieldError";
import { freePlayerName } from "@/lib/listedPlayers";
import type { Player } from "@/lib/types";
import type { LeagueMember } from "../settingsApi";

// Linking a member to a player (#332), under their row in League settings >
// Members: pick one of the league's players and Link. The player takes the
// account's name. Players linked to someone else aren't offered; players whose
// account left (hidden) are, marked, since they're who a rejoining member was.
// A refusal (the player made at join has matches) shows under the field. A
// member with no player (a league's creator gets none) can instead be given a
// new one named after them: Create player.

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
  onCreate,
  onCancel,
}: {
  member: LeagueMember;
  members: LeagueMember[];
  /** The league's players, or null while they load. */
  players: Player[] | null;
  error: string | null;
  /** What is being saved, if anything. */
  busy: "link" | "create" | null;
  onLink: (player: Player) => void;
  onCreate: () => void;
  onCancel: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  // Null until the admin picks: until then the suggestion below is picked.
  const [chosen, setChosen] = useState<number | "" | null>(null);
  const errorId = `link-error-${member.userId}`;
  const helpId = `link-help-${member.userId}`;
  const headingId = `link-heading-${member.userId}`;

  const offered = useMemo(() => {
    const taken = new Set(members.flatMap((m) => (m.userId !== member.userId && m.player ? [m.player.id] : [])));
    return (players ?? [])
      .filter((p) => !taken.has(p.id))
      .map((p) => (p.hidden ? { ...p, name: `${p.name} (left the league)`, hidden: undefined } : p));
  }, [members, member.userId, players]);

  // A free player with the member's own name is most likely theirs from before.
  const sameName = players?.find(
    (p) => p.id !== member.player?.id && p.name.toLowerCase() === member.name.toLowerCase() && offered.some((o) => o.id === p.id),
  );
  const picked = chosen ?? sameName?.id ?? member.player?.id ?? "";

  useEffect(() => field.current?.focus(), [players]);
  useEffect(() => {
    if (error) field.current?.focus();
  }, [error]);

  // The player as stored, without the "(left the league)" shown in the list.
  const target = players?.find((p) => p.id === picked && offered.some((o) => o.id === p.id));
  const changes = !!target && target.id !== member.player?.id;
  const link = () => {
    if (!busy && target && changes) onLink(target);
  };

  return (
    <form
      aria-labelledby={headingId}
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
      <p id={headingId} className="font-medium">
        {member.name}&apos;s player
      </p>
      {players === null ? (
        <p className="text-muted-foreground">Loading players…</p>
      ) : (
        <div className="max-w-sm">
          <PlayerSearchSelect
            ref={field}
            players={offered}
            value={picked}
            onChange={setChosen}
            ariaLabel={`${member.name}'s player`}
            ariaDescribedBy={error ? `${errorId} ${helpId}` : helpId}
          />
        </div>
      )}
      <FieldError id={errorId} message={error} />
      <p id={helpId} className="text-pretty text-muted-foreground">
        {linkHelp(member, target, players ?? [])}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          size="sm"
          aria-disabled={!!busy || !changes || undefined}
          className="max-lg:h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        >
          {busy === "link" ? "Linking…" : "Link"}
        </Button>
        {!member.player && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-disabled={!!busy || undefined}
            aria-label={`Create player named ${member.name}`}
            className="max-lg:h-11"
            onClick={() => {
              if (!busy) onCreate();
            }}
          >
            {busy === "create" ? "Creating…" : "Create player"}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} className="max-lg:h-11">
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** What linking the picked player does, in words: the exact name it ends up with, and what happens to the member's current player. */
function linkHelp(member: LeagueMember, target: Player | undefined, players: Player[]): string {
  const current = member.player;
  // Before the rename, the current player is deleted (made for the account) or unlinked, back to its name from before the link (#343).
  const after = players.flatMap((p) =>
    p.id !== current?.id ? [p] : current.createdForAccount ? [] : [{ ...p, name: current.nameBeforeLink ?? p.name }],
  );
  const result = target && freePlayerName(after, member.name, target.id);
  const renamed = target && target.id !== current?.id ? (target.name === result ? `${target.name} keeps its name.` : `${target.name} is renamed ${result}.`) : "";
  if (!current) return `If ${member.name} played before, pick that player. If not, create a player named ${member.name}. ${renamed}`.trim();
  if (!renamed) return `Pick another player for ${member.name}.`;
  if (current.createdForAccount) return `${renamed} ${current.name} is deleted, which only works while it has no matches.`;
  // An older player is unlinked (#343): it keeps its matches and gets its name from before back.
  const back = current.nameBeforeLink && current.nameBeforeLink !== current.name ? ` and goes back to the name ${current.nameBeforeLink}` : "";
  return `${renamed} ${current.name} is unlinked${back}, keeping its matches.`;
}
