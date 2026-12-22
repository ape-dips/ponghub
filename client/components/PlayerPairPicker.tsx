"use client";

import { useRouter, useSearchParams } from "next/navigation";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import type { Player } from "@/lib/types";
import { useLeagueHref } from "@/components/league/useLeague";

type PlayerPairPickerProps = {
  players: Player[];
  playerAId: number | undefined;
  playerBId: number | undefined;
  /** The page the picks go to, as `?a=…&b=…` (league prefix added here). */
  path: string;
};

/** Player A and Player B, side by side from sm. Picking writes the URL; each side leaves out the other's player. */
export default function PlayerPairPicker({ players, playerAId, playerBId, path }: PlayerPairPickerProps) {
  const toHref = useLeagueHref();
  const router = useRouter();
  const searchParams = useSearchParams();

  const choose = (key: "a" | "b") => (value: number | "") => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (typeof value === "number") params.set(key, String(value));
    else params.delete(key);
    const query = params.toString();
    router.push(toHref(query ? `${path}?${query}` : path), { scroll: false });
  };

  const selector = (key: "a" | "b", label: string, value: number | undefined, other: number | undefined) => (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="text-sm text-muted-foreground" aria-hidden="true">
        {label}
      </span>
      <PlayerSearchSelect
        players={players}
        value={value ?? ""}
        onChange={choose(key)}
        ariaLabel={label}
        allowEmptyOption
        // A player can't be set against themselves.
        excludedIds={other != null ? [other] : undefined}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      {selector("a", "Player A", playerAId, playerBId)}
      {selector("b", "Player B", playerBId, playerAId)}
    </div>
  );
}
