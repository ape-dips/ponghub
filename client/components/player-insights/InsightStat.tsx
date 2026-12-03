"use client";

import type { ReactNode } from "react";
import { tileStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";

type InsightStatProps = {
  label: string;
  value: ReactNode;
  helper?: string;
  /** Colour class for the value, e.g. `text-win`. */
  tone?: string;
  className?: string;
};

/** One stat tile: label, the number, and a muted line of context. */
export default function InsightStat({ label, value, helper, tone = "text-foreground", className }: InsightStatProps) {
  return (
    <div className={cn(tileStyle, "flex min-w-0 flex-col gap-1", className)}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn("break-words font-stats text-2xl", tone)}>{value}</p>
      {helper ? <p className="text-sm text-muted-foreground">{helper}</p> : null}
    </div>
  );
}
