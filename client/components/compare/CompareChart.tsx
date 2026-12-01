"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import type { EloTimelinePoint } from "@/lib/playerStats";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { panelStyle, sectionHeadingStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";

type CompareChartProps = {
  historyA: EloTimelinePoint[];
  historyB: EloTimelinePoint[];
  nameA: string;
  nameB: string;
  isMounted: boolean;
};

/** A swatch and a name, for the legend above the chart. */
function LegendItem({ swatch, name }: { swatch: string; name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className={cn("h-0.5 w-5 shrink-0 rounded-full", swatch)} aria-hidden="true" />
      <span className="truncate" title={name}>
        {name}
      </span>
    </span>
  );
}

/** Both players' ELO by match number, overlaid. */
export default function CompareChart({ historyA, historyB, nameA, nameB, isMounted }: CompareChartProps) {
  const data = useMemo(
    () =>
      Array.from({ length: Math.max(historyA.length, historyB.length) }, (_, i) => ({
        index: i,
        playerA: historyA[i] != null ? Math.round(historyA[i].rating) : null,
        playerB: historyB[i] != null ? Math.round(historyB[i].rating) : null,
      })),
    [historyA, historyB],
  );

  const [min, max] = useMemo(() => {
    const values = data.flatMap((d) => [d.playerA, d.playerB]).filter((v): v is number => v != null);
    if (values.length === 0) return [300, 600];
    return [Math.floor((Math.min(...values) - 20) / 50) * 50, Math.ceil((Math.max(...values) + 20) / 50) * 50];
  }, [data]);

  if (data.length < 2) return null;

  const config: ChartConfig = {
    playerA: { label: nameA, color: "var(--chart-1)" },
    playerB: { label: nameB, color: "var(--chart-2)" },
  };

  return (
    <section aria-labelledby="compare-elo" className={cn(panelStyle, "flex min-w-0 flex-col gap-3")}>
      <h2 id="compare-elo" className={sectionHeadingStyle}>
        ELO by match
      </h2>
      <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <LegendItem swatch="bg-chart-1" name={nameA} />
        <LegendItem swatch="bg-chart-2" name={nameB} />
      </div>
      {!isMounted ? (
        <div className="h-56 w-full" aria-hidden="true" />
      ) : (
        <ChartContainer config={config} className="aspect-auto h-56 w-full">
          <LineChart data={data} margin={{ left: 0, right: 8, bottom: 4, top: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={40}
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              domain={[min, max]}
            />
            <XAxis dataKey="index" hide />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Line type="monotone" dataKey="playerA" name={nameA} stroke="var(--color-playerA)" strokeWidth={2.5} dot={false} connectNulls isAnimationActive={false} />
            <Line type="monotone" dataKey="playerB" name={nameB} stroke="var(--color-playerB)" strokeWidth={2.5} dot={false} connectNulls isAnimationActive={false} />
          </LineChart>
        </ChartContainer>
      )}
    </section>
  );
}
