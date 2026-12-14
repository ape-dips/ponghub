"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import type { ReactNode } from "react";
import type { LeaderboardSort, SortKey } from "@/lib/leaderboardSort";
import { cn } from "@/lib/utils";

type SortHeaderProps = {
  label: ReactNode;
  sortKey: SortKey;
  sort: LeaderboardSort;
  onSort: (key: SortKey) => void;
  align?: "left" | "right";
  className?: string;
  /** Spelled out for pointer users, e.g. what "7 days" counts. */
  title?: string;
};

/**
 * A column header that sorts the table from `lg`, where the table is dense
 * and used with a mouse or keyboard. Phones get the plain label and the
 * ranked order.
 */
export default function SortHeader({ label, sortKey, sort, onSort, align = "right", className, title }: SortHeaderProps) {
  const active = sort.key === sortKey;
  const ariaSort = active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined;
  const Arrow = sort.direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={ariaSort} title={title} className={cn(align === "right" ? "text-right" : "text-left", className)}>
      <span className="lg:hidden">{label}</span>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          "hidden min-h-6 items-center gap-1 rounded-sm uppercase tracking-widest outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:inline-flex",
          align === "right" && "flex-row-reverse",
          active && "text-foreground",
        )}
      >
        {label}
        <Arrow className={cn("size-3", !active && "invisible")} aria-hidden="true" />
      </button>
    </th>
  );
}
