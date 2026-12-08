"use client";

import { Minus, Plus } from "lucide-react";
import { groupName, groupSizes, maxGroupCount } from "@/lib/tournamentGroups";
import type { Player } from "@/lib/types";
import { groupProblem } from "./bracket";
import { Segmented } from "./Segmented";

type GroupOptionsProps = {
  players: number;
  groups: number;
  advance: 1 | 2;
  onGroups: (n: number) => void;
  onAdvance: (n: 1 | 2) => void;
};

const stepper = "flex size-11 items-center justify-center rounded-lg border border-input text-foreground transition-colors hover:bg-muted disabled:opacity-40 lg:size-9";

/** Group count, how many go through, and what that makes. */
export function GroupOptions({ players, groups, advance, onGroups, onAdvance }: GroupOptionsProps) {
  const max = maxGroupCount(players);
  const problem = players >= 2 ? groupProblem(players, groups, advance) : null;
  return (
    <div className="grid grid-cols-2 gap-4">
      <div className="space-y-2">
        <span id="group-count-label" className="block text-sm font-medium text-foreground">Groups</span>
        <div role="group" aria-labelledby="group-count-label" className="flex items-center gap-2">
          <button type="button" className={stepper} aria-label="Fewer groups" disabled={groups <= 1} onClick={() => onGroups(groups - 1)}>
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <output aria-live="polite" className="w-8 text-center font-stats text-lg text-foreground">{groups}</output>
          <button type="button" className={stepper} aria-label="More groups" disabled={groups >= max} onClick={() => onGroups(groups + 1)}>
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="space-y-2">
        <span className="block text-sm font-medium text-foreground">Advance per group</span>
        <Segmented
          label="Advance per group"
          value={String(advance)}
          onChange={(v) => onAdvance(v === "1" ? 1 : 2)}
          options={[{ value: "1", label: "1" }, { value: "2", label: "2" }]}
        />
      </div>
      {problem && <p className="col-span-2 text-sm text-warning">{problem}</p>}
    </div>
  );
}

type PreviewProps = {
  seeded: Player[];
  rating: (player: Player) => number;
  kind: "knockout" | "groups";
  groups: number;
  advance: 1 | 2;
};

/**
 * Who's seeded where: the seed list for a knockout. For groups, the top seed
 * heading each group; the rest are drawn when the tournament is created.
 */
export function CreatePreview({ seeded, rating, kind, groups, advance }: PreviewProps) {
  if (seeded.length === 0) {
    return <p className="text-sm text-muted-foreground">No players selected.</p>;
  }
  if (kind === "knockout") {
    return (
      <ol aria-label="Seeds" className="divide-y divide-border rounded-lg border border-border">
        {seeded.map((player, i) => (
          <li key={player.id} className="flex min-h-11 items-center gap-3 px-3">
            <span className="w-6 shrink-0 text-right font-stats text-sm text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-sm text-foreground" title={player.name}>{player.name}</span>
            <span className="shrink-0 font-stats text-xs text-muted-foreground">{rating(player)}</span>
          </li>
        ))}
      </ol>
    );
  }

  const sizes = groupSizes(seeded.length, Math.max(groups, 1));
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {`${groups} ${groups === 1 ? "group" : "groups"} of ${[...new Set(sizes)].join(" and ")} · ${groups * advance} advance`}
      </p>
      <p className="text-sm text-muted-foreground">
        The top {groups === 1 ? "seed heads the group" : `${groups} seeds head one group each`}. The rest are drawn at random when you create the tournament.
      </p>
      <ul aria-label="Groups" className="grid grid-cols-2 gap-2">
        {sizes.map((size, i) => (
          <li key={i} className="min-w-0 rounded-lg border border-border px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{groupName(i)}</p>
            <p className="mt-1 truncate text-sm text-foreground" title={seeded[i]?.name}>{seeded[i]?.name}</p>
            <p className="text-sm text-muted-foreground">+{size - 1} drawn</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
