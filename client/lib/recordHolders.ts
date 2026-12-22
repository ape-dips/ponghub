import { leagueHref } from "@/lib/leaguePaths";

/** A Hall of Fame record holder. `href` is their Insights page, null for a player who left the league (#332): shown, not linked. */
export type Holder = { name: string; href: string | null };

/** Builds each record's holders: linked to Insights inside `leagueId` (null: the old URLs), unlinked when hidden. */
export function holderFactory(players: { id: number; hidden?: true }[], leagueId: string | null) {
  const hiddenIds = new Set(players.filter((player) => player.hidden).map((player) => player.id));
  return (id: number, name: string): Holder => ({
    name,
    href: hiddenIds.has(id) ? null : leagueHref(leagueId, `/players/insights?player=${id}`),
  });
}
