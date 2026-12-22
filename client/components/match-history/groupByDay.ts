import { formatDayHeading, localDayNumber } from "@/lib/dates";
import type { Match } from "@/lib/types";

export type DayGroup = { key: string; heading: string; matches: Match[] };

/**
 * Splits matches, already newest first, into runs of one calendar day in the league's
 * zone (#434), each with its heading ("Today", "Sat 19 Dec"). The list groups only the
 * rows it shows, so a day that goes on past a page boundary keeps one heading and
 * Show more adds to it.
 */
export function groupByDay(matches: Match[], now: number): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const match of matches) {
    const key = String(localDayNumber(match.recordedAt));
    const last = groups.at(-1);
    if (last?.key === key) {
      last.matches.push(match);
    } else {
      groups.push({ key, heading: formatDayHeading(match.recordedAt, now), matches: [match] });
    }
  }
  return groups;
}
