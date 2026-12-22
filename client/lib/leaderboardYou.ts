import type { AccountMembership } from "@/components/auth/accountApi";
import type { EloRatingSnapshot } from "./elo";
import { leaderboardRowKey, type LeaderboardRowData } from "./leaderboardRows";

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

/** How long the Leaderboard says what your last match did (#410), and the fade at its end. */
export const LAST_MATCH_NOTE_MS = 10 * 60_000;
export const LAST_MATCH_FADE_MS = 1_000;

/**
 * Each player's ELO change in their latest match, from the replay's snapshots
 * (oldest first). Derived from the match history like every rating, never
 * stored. `shown` makes a rating the whole number the Leaderboard shows, so
 * the change is exactly the difference the row shows: rounded from the replay,
 * or truncated where it shows the stored ELO (stored truncated).
 */
export function lastMatchDeltas(
  snapshots: readonly EloRatingSnapshot[],
  initialRating: number,
  shown: (rating: number) => number = Math.round,
): Map<number, number> {
  const rating = new Map<number, number>();
  const deltas = new Map<number, number>();
  const step = (id: number, after: number) => {
    deltas.set(id, shown(after) - shown(rating.get(id) ?? initialRating));
    rating.set(id, after);
  };
  for (const snapshot of snapshots) {
    step(snapshot.playerOneId, snapshot.playerOneRating);
    step(snapshot.playerTwoId, snapshot.playerTwoRating);
  }
  return deltas;
}

export type LastMatch = { delta: number; rank: number; at: number };

type LastMatchRow = Pick<LeaderboardRowData, "id" | "league" | "rank" | "lastPlayedAt" | "lastMatchDelta">;

/** The newest last match among your rows (the combined Leaderboard can have one per league), with that row's rank. */
export function yourLastMatch(rows: readonly LastMatchRow[], yours: ReadonlySet<string>): LastMatch | null {
  let newest: LastMatch | null = null;
  for (const row of rows) {
    if (!yours.has(leaderboardRowKey(row)) || row.lastMatchDelta === undefined || !row.lastPlayedAt) continue;
    const at = Date.parse(row.lastPlayedAt);
    if (Number.isFinite(at) && (!newest || at > newest.at)) newest = { delta: row.lastMatchDelta, rank: row.rank, at };
  }
  return newest;
}

export type NotePhase = "shown" | "fading" | "gone";

/**
 * Whether the note shows at `now`: for LAST_MATCH_NOTE_MS after the match,
 * fading in its last LAST_MATCH_FADE_MS. A match a little ahead of this device's
 * clock still shows; one a whole window ahead doesn't.
 */
export function lastMatchNotePhase(at: number, now: number): NotePhase {
  const age = now - at;
  if (age >= LAST_MATCH_NOTE_MS || age <= -LAST_MATCH_NOTE_MS) return "gone";
  return age >= LAST_MATCH_NOTE_MS - LAST_MATCH_FADE_MS ? "fading" : "shown";
}

type Span = { top: number; bottom: number };

/**
 * Whether your row is pinned as a bar, and which way the row is. `area` is the
 * screen between the header and the bar's top line, `table` the Leaderboard's
 * table and `row` your row, all in viewport pixels. A row is on screen while
 * its middle is. The bar only ever covers the table: once the table ends above
 * the bar's line (or hasn't reached it) there is no bar, so it never hides what
 * comes after the table.
 */
export function pinnedBar({ area, table, row }: { area: Span; table: Span; row: Span | null }): "up" | "down" | null {
  if (!row) return null;
  const middle = (row.top + row.bottom) / 2;
  if (middle > area.top && middle < area.bottom) return null;
  if (table.top >= area.bottom || table.bottom <= area.bottom) return null;
  return middle <= area.top ? "up" : "down";
}
