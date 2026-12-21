import { cn } from "@/lib/utils";

type FilterStatusProps = {
  /** How many matches the filters let through. */
  count: number;
  hasActiveFilters: boolean;
  /** The `leaderboardMatchTotals` toggle: show the count to everyone, not only screen readers. */
  showCount: boolean;
};

/**
 * What the filters found, in a live region that's always in the page, so a
 * screen reader hears each change. Seen only when it's none, or with the toggle.
 */
export default function FilterStatus({ count, hasActiveFilters, showCount }: FilterStatusProps) {
  const text =
    count === 0
      ? "No matches for these filters."
      : hasActiveFilters || showCount
        ? `${count} ${count === 1 ? "match" : "matches"}`
        : "";
  return (
    <p role="status" className={cn("text-sm text-muted-foreground tabular-nums", count > 0 && !showCount && "sr-only")}>
      {text}
    </p>
  );
}
