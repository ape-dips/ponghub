"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";
import type { Player } from "@/lib/types";
import { Status } from "../parts";
import { focusSectionHeading } from "../focus";
import { linkMemberPlayer, type LeagueMember } from "../settingsApi";
import { sameNamePairs, type PlayerPair } from "./sameNamePairs";

// Link people to players with the same name in one go (#340), above the member
// list in League settings > Members. The action shows only while a pair exists.
// It opens a review list, every pair ticked: untick the ones that aren't right
// and confirm. Each pair is one PUT .../members/[userId]/player, so the rules
// are the link panel's (#332). A refusal (409) is shown on its pair, never merged.

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;
const matches = (count: number) => (count === 0 ? "no matches" : count === 1 ? "1 match" : `${count} matches`);
const TRIGGER = "[data-link-same-name]";

type Result = { ok: true } | { ok: false; error: string };

export function SameNameLinks({
  leagueId,
  members,
  players,
  busy,
  onSaving,
  onApplied,
}: {
  leagueId: string;
  members: LeagueMember[];
  players: Player[] | null;
  /** Something else on the page is saving. */
  busy: boolean;
  onSaving: (saving: boolean) => void;
  /** Reload the members and players, after the pairs that went through. */
  onApplied: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const pairs = players ? sameNamePairs(members, players) : [];

  const close = () => {
    setOpen(false);
    // The action is gone when nothing is left to link.
    setTimeout(() => {
      const trigger = document.querySelector<HTMLElement>(TRIGGER);
      if (trigger) trigger.focus();
      else focusSectionHeading();
    });
  };

  if (open) {
    return <ReviewList leagueId={leagueId} pairs={pairs} onSaving={onSaving} onApplied={onApplied} onClose={close} />;
  }
  if (!pairs.length) return null;
  return (
    <div>
      <Button
        data-link-same-name
        size="sm"
        variant="outline"
        aria-disabled={busy || undefined}
        className="max-lg:h-11"
        onClick={() => {
          if (!busy) setOpen(true);
        }}
      >
        Link {people(pairs.length)} to {pairs.length === 1 ? "a player" : "players"} with the same name
      </Button>
    </div>
  );
}

function ReviewList({
  leagueId,
  pairs: found,
  onSaving,
  onApplied,
  onClose,
}: {
  leagueId: string;
  pairs: PlayerPair[];
  onSaving: (saving: boolean) => void;
  onApplied: () => void | Promise<void>;
  onClose: () => void;
}) {
  // The pairs as they were when the list opened, so a refused pair stays in view after the lists reload.
  const [pairs] = useState(found);
  const [ticked, setTicked] = useState(() => new Set(pairs.map((p) => p.member.userId)));
  const [results, setResults] = useState<Record<string, Result>>({});
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);

  const todo = pairs.filter((p) => ticked.has(p.member.userId) && !results[p.member.userId]?.ok);
  const refused = Object.values(results).filter((r) => !r.ok).length;
  const linked = Object.values(results).filter((r) => r.ok).length;

  const confirm = async () => {
    if (saving || !todo.length) return;
    setSaving(true);
    onSaving(true);
    setSummary(null);
    const next = { ...results };
    // One at a time: each write takes the league's lock.
    for (const { member, player } of todo) {
      try {
        await linkMemberPlayer(leagueId, member.userId, player.id);
        next[member.userId] = { ok: true };
      } catch (failure) {
        next[member.userId] = { ok: false, error: errorMessage(failure) };
      }
    }
    const done = todo.filter((p) => next[p.member.userId].ok).length;
    setResults(next);
    // A pair with an answer isn't ticked again unless the admin does it.
    setTicked((set) => new Set([...set].filter((id) => !next[id])));
    setSummary(done === todo.length ? `Linked ${people(done)}.` : `Linked ${people(done)}. ${people(todo.length - done)} could not be linked.`);
    try {
      await onApplied();
    } finally {
      setSaving(false);
      onSaving(false);
    }
  };

  return (
    <form
      aria-labelledby="same-name-heading"
      onSubmit={(event) => {
        event.preventDefault();
        void confirm();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !saving) {
          event.stopPropagation();
          onClose();
        }
      }}
      className="flex w-full flex-col gap-3 rounded-lg border border-border bg-card px-3 py-3 text-sm text-card-foreground"
    >
      <p id="same-name-heading" className="font-medium">
        Link people to players with the same name
      </p>
      <p id="same-name-help" className="text-pretty text-muted-foreground">
        Untick anyone who isn&apos;t the same person. Each player keeps its matches and takes the person&apos;s name. A player made when someone joined is deleted.
      </p>
      <ul aria-describedby="same-name-help" className="flex flex-col divide-y divide-border">
        {pairs.map(({ member, player, matches: count }, index) => {
          const result = results[member.userId];
          const errorId = `same-name-error-${member.userId}`;
          return (
            <li key={member.userId} className="py-1">
              <label className="flex min-h-11 items-start gap-3 py-1.5 lg:min-h-8">
                <input
                  ref={index === 0 ? first : undefined}
                  type="checkbox"
                  className="mt-0.5 size-5 shrink-0 accent-primary lg:size-4"
                  checked={ticked.has(member.userId)}
                  disabled={result?.ok}
                  aria-describedby={result && !result.ok ? errorId : undefined}
                  onChange={(event) =>
                    setTicked((set) => {
                      const copy = new Set(set);
                      if (event.target.checked) copy.add(member.userId);
                      else copy.delete(member.userId);
                      return copy;
                    })
                  }
                />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{member.name}</span>
                  <span className="block break-words text-muted-foreground">
                    {result?.ok ? `Linked to ${player.name}.` : `Player ${player.name}, ${matches(count)}`}
                  </span>
                </span>
              </label>
              {result && !result.ok && <FieldError id={errorId} message={result.error} />}
            </li>
          );
        })}
      </ul>
      <Status message={summary} error={refused > 0 && linked === 0} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" aria-disabled={saving || !todo.length || undefined} className="max-lg:h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
          {saving ? "Linking…" : todo.length ? `Link ${people(todo.length)}` : "Link"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose} className="max-lg:h-11">
          {linked || refused ? "Close" : "Cancel"}
        </Button>
      </div>
    </form>
  );
}
