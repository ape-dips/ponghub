"use client";

import { useMemo, useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import type { EloTimelinePoint } from "@/lib/playerStats";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { panelStyle, sectionHeadingStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { buildEloChartData, filterEloHistory, type EloHistoryLimit, type EloHistoryRange } from "./eloHistory";
import { chartDateFormatter, chartDateTimeFormatter, eloDeltaFormatter, ELO_CHART_MATCH_LIMIT, numberFormatter } from "./formatters";

type EloChartDatum = {
  xValue: number;
  label: string;
  rating: number;
  ratingDelta: number;
  opponentName: string | null;
  result: "initial" | "win" | "loss";
  playedAt: string | null;
  score: [number, number] | null;
};

const ELO_CHART_CONFIG: ChartConfig = {
  rating: { label: "ELO rating", color: "var(--chart-1)" },
} satisfies ChartConfig;

const LIMITS: ReadonlyArray<[EloHistoryLimit, string]> = [[10, "10"], [20, "20"], [50, "50"], ["all", "All"]];
const RANGES: ReadonlyArray<[EloHistoryRange, string]> = [["day", "Day"], ["week", "Week"], ["month", "Month"], ["all", "All"]];

function Toggle<T extends string | number>({ label, options, value, onChange }: {
  label: string;
  options: ReadonlyArray<[T, string]>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ButtonGroup aria-label={label} className="flex-nowrap">
      {options.map(([option, text]) => (
        <Button
          key={String(option)}
          size="sm"
          variant={option === value ? "default" : "ghost"}
          aria-pressed={option === value}
          className="h-11 min-w-11 rounded-none px-3 tabular-nums lg:h-9"
          onClick={() => onChange(option)}
        >
          {text}
        </Button>
      ))}
    </ButtonGroup>
  );
}

function EloTooltip({ value, data }: { value: number; data: EloChartDatum }) {
  if (data.result === "initial") {
    return <p className="font-semibold text-foreground">Starting rating {Math.round(value)}</p>;
  }
  return (
    <div className="space-y-1">
      <p className="font-semibold text-foreground">
        {Math.round(value)} ELO ({eloDeltaFormatter.format(Math.round(data.ratingDelta))})
      </p>
      <p className="text-muted-foreground">
        {data.result === "win" ? "Beat" : "Lost to"} {data.opponentName ?? "unknown opponent"}
        {data.score ? ` ${data.score[0]}–${data.score[1]}` : ""}
      </p>
      {data.playedAt ? (
        <p className="text-muted-foreground">{chartDateTimeFormatter.format(new Date(data.playedAt))}</p>
      ) : null}
    </div>
  );
}

type EloHistoryPanelProps = {
  history: EloTimelinePoint[];
  playerName: string;
  isMounted: boolean;
};

export default function EloHistoryPanel({ history, playerName, isMounted }: EloHistoryPanelProps) {
  const [limit, setLimit] = useState<EloHistoryLimit>(ELO_CHART_MATCH_LIMIT);
  const [range, setRange] = useState<EloHistoryRange>("all");

  const data = useMemo(
    () =>
      buildEloChartData(filterEloHistory(history, range, limit), (playedAt, result) =>
        result === "initial" || !playedAt ? "Start" : chartDateFormatter.format(new Date(playedAt)),
      ) as EloChartDatum[],
    [history, range, limit],
  );

  const hasTimeline = data.length > 1;
  const delta = hasTimeline ? data[data.length - 1].rating - data[0].rating : 0;
  const TrendIcon = delta >= 0 ? TrendingUp : TrendingDown;
  const [min, max] = useMemo(() => {
    if (data.length === 0) return [0, 0];
    const values = data.map((point) => point.rating);
    return [Math.floor((Math.min(...values) - 10) / 100) * 100, Math.ceil((Math.max(...values) + 10) / 100) * 100];
  }, [data]);

  return (
    <section aria-labelledby="elo-history" className={cn(panelStyle, "flex flex-col gap-3")}>
      <div className="flex flex-col gap-1">
        <h2 id="elo-history" className={sectionHeadingStyle}>
          ELO history
        </h2>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {hasTimeline ? (
            <>
              <TrendIcon className={cn("size-4", delta >= 0 ? "text-win" : "text-loss")} aria-hidden="true" />
              <span className="font-stats">{eloDeltaFormatter.format(Math.round(delta))}</span> over this span
            </>
          ) : (
            `Record a match to plot ${playerName}'s rating.`
          )}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Toggle label="Last matches" options={LIMITS} value={limit} onChange={setLimit} />
        <Toggle label="Period" options={RANGES} value={range} onChange={setRange} />
      </div>
      {!hasTimeline ? (
        <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
          Not enough matches yet to chart rating movement.
        </div>
      ) : !isMounted ? (
        <div className="h-56 w-full" aria-hidden="true" />
      ) : (
        <ChartContainer config={ELO_CHART_CONFIG} className="aspect-auto h-56 w-full">
          <LineChart accessibilityLayer data={data} margin={{ left: 0, right: 8, bottom: 4, top: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={40}
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              domain={[min, max]}
              tickFormatter={(value: number) => numberFormatter.format(Math.round(value))}
            />
            <XAxis dataKey="xValue" type="number" domain={["dataMin", "dataMax"]} hide />
            <ChartTooltip
              cursor={{ strokeDasharray: "4 4" }}
              content={
                <ChartTooltipContent
                  hideIndicator
                  formatter={(value, _name, item) => {
                    const datum = item?.payload as EloChartDatum | undefined;
                    return datum ? <EloTooltip value={value as number} data={datum} /> : null;
                  }}
                />
              }
            />
            <Line
              dataKey="rating"
              type="monotone"
              stroke="var(--color-rating)"
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ChartContainer>
      )}
    </section>
  );
}
