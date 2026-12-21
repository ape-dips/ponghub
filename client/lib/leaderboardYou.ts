import type { AccountMembership } from "@/components/auth/accountApi";

/**
 * The Leaderboard rows that are the signed-in user's own (#312): the league
 * player each membership plays as. `leagueId` is the league being shown, or
 * null on the combined Leaderboard (#333), which has a row per league and keys
 * them with the league's id (`leaderboardRowKey`).
 */
export function yourRowKeys(
  memberships: Pick<AccountMembership, "leagueId" | "playerId">[] | null,
  leagueId: string | null,
): Set<string> {
  const keys = new Set<string>();
  for (const { leagueId: id, playerId } of memberships ?? []) {
    if (playerId === undefined) continue;
    if (leagueId === null) keys.add(`${id}/${playerId}`);
    else if (id === leagueId) keys.add(String(playerId));
  }
  return keys;
}

/**
 * The rows a phone shows before "Show all": the first `top`, and the user's own
 * rows further down (#312), so "Top 10, you, Show all". `keys` are the row keys
 * in the order shown.
 */
export function phoneShownKeys(keys: string[], yours: ReadonlySet<string>, top: number): Set<string> {
  return new Set(keys.filter((key, index) => index < top || yours.has(key)));
}
