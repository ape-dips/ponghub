"use client";

import type { ReactNode } from "react";

type InsightStatProps = {
  label: string;
  value: ReactNode;
  helper?: string;
};

export default function InsightStat({ label, value, helper }: InsightStatProps) {
  return (
    <div className="space-y-1 rounded-xl border border-zinc-100 bg-zinc-50 p-4 shadow-inner">
      <p className="text-xs font-semibold uppercase tracking-[0.35em] text-zinc-500">{label}</p>
      <p className="text-2xl font-semibold text-zinc-900">{value}</p>
      {helper ? <p className="text-xs text-zinc-500">{helper}</p> : null}
    </div>
  );
}
