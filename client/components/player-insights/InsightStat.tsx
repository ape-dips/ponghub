"use client";

import type { ReactNode } from "react";

type InsightStatProps = {
  label: string;
  value: ReactNode;
  helper?: string;
};

export default function InsightStat({ label, value, helper }: InsightStatProps) {
  return (
    <div className="space-y-1 rounded-xl border border-border bg-muted/30 p-4 shadow-inner">
      <p className="text-xs font-semibold uppercase tracking-[0.35em] text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold text-foreground">{value}</p>
      {helper ? <p className="text-xs text-muted-foreground">{helper}</p> : null}
    </div>
  );
}
