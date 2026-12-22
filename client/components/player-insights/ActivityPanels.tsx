"use client";

import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, XAxis } from "recharts";
import type { PlayerInsights } from "@/lib/playerStats";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { panelStyle, sectionHeadingStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { formatHour, formatWeekday, listFormatter, MIN_MATCHES_TO_FILTER, WEEKDAY_DISPLAY_ORDER } from "./formatters";

type Bucket = { key: number; label: string; tick: string; count: number };

const CHART_CONFIG: ChartConfig = {
  count: { label: "Matches played", color: "var(--chart-1)" },
} satisfies ChartConfig;

const TICK = { fill: "var(--muted-foreground)", fontSize: 12 };

const peaks = (buckets: Bucket[]) => {
  const max = Math.max(0, ...buckets.map((bucket) => bucket.count));
  return { max, labels: buckets.filter((bucket) => max > 0 && bucket.count === max).map((bucket) => bucket.label) };
};

function ActivityPanel({ id, title, buckets, summary, labelBars, isMounted }: {
  id: string;
  title: string;
  buckets: Bucket[];
  summary: (peakLabels: string) => string;
  labelBars: boolean;
  isMounted: boolean;
}) {
  const { max, labels } = peaks(buckets);
  return (
    <section aria-labelledby={id} className={cn(panelStyle, "flex min-w-0 flex-col gap-3")}>
      <div className="flex flex-col gap-1">
        <h2 id={id} className={sectionHeadingStyle}>
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">
          {max > 0 ? summary(listFormatter.format(labels)) : "No matches recorded yet."}
        </p>
      </div>
      {max === 0 ? null : !isMounted ? (
        <div className="h-48 w-full" aria-hidden="true" />
      ) : (
        <ChartContainer config={CHART_CONFIG} className="aspect-auto h-48 w-full">
          <BarChart accessibilityLayer data={buckets} margin={{ top: 20, left: 0, right: 0, bottom: 0 }} barCategoryGap={labelBars ? "20%" : 2}>
            <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="var(--border)" />
            <XAxis dataKey="tick" tickLine={false} axisLine={false} tickMargin={8} tick={TICK} minTickGap={4} />
            <ChartTooltip
              cursor={{ fill: "var(--muted)", opacity: 0.4 }}
              content={
                <ChartTooltipContent
                  hideIndicator
                  formatter={(value, _name, item) => {
                    const bucket = item?.payload as Bucket | undefined;
                    if (!bucket) return null;
                    return (
                      <div className="space-y-1">
                        <p className="font-semibold text-foreground">{bucket.label}</p>
                        <p className="text-muted-foreground">
                          {value as number} {value === 1 ? "match" : "matches"}
                        </p>
                      </div>
                    );
                  }}
                />
              }
            />
            <Bar dataKey="count" fill="var(--color-count)" radius={[6, 6, 0, 0]}>
              {labelBars ? <LabelList dataKey="count" position="top" offset={6} className="fill-foreground" fontSize={12} /> : null}
            </Bar>
          </BarChart>
        </ChartContainer>
      )}
    </section>
  );
}

/** When the player plays: weekdays and the hours of the day they play in. */
export default function ActivityPanels({ insights, isMounted }: { insights: PlayerInsights; isMounted: boolean }) {
  // Monday to Friday, plus a weekend day when the player has matches on it.
  const weekdays = useMemo<Bucket[]>(
    () =>
      WEEKDAY_DISPLAY_ORDER.map((day) => ({
        key: day,
        label: formatWeekday(day, "long"),
        tick: formatWeekday(day, "short"),
        count: insights.dayOfWeekCounts?.find((item) => item.day === day)?.count ?? 0,
      })).filter((bucket) => (bucket.key >= 1 && bucket.key <= 5) || bucket.count > 0),
    [insights],
  );
  const allHours = useMemo<Bucket[]>(
    () =>
      Array.from({ length: 24 }, (_, hour) => ({
        key: hour,
        label: formatHour(hour),
        tick: formatHour(hour).slice(0, 2),
        count: insights.hourlyDistribution?.find((bucket) => bucket.hour === hour)?.count ?? 0,
      })),
    [insights],
  );
  // The working day, widened to any hour the player has played, so the busiest hour is always on the chart.
  const active = allHours.filter((bucket) => bucket.count > 0).map((bucket) => bucket.key);
  const shownHours = allHours.slice(Math.min(6, ...active), Math.max(18, ...active) + 1);

  // No matches: the ELO history already says so. One match: a chart of one bar compares nothing (#430).
  if (insights.totalMatches === 0) return null;
  if (insights.totalMatches < MIN_MATCHES_TO_FILTER) {
    return <p className="text-sm text-pretty text-muted-foreground">Filters and the weekday and hour charts show from 2 matches.</p>;
  }

  return (
    <div className="grid min-w-0 gap-8 md:gap-6 lg:grid-cols-2">
      <ActivityPanel
        id="weekly-cadence"
        title="Matches by weekday"
        buckets={weekdays}
        summary={(days) => `Most matches land on ${days}.`}
        labelBars
        isMounted={isMounted}
      />
      <ActivityPanel
        id="daily-rhythm"
        title="Matches by hour"
        buckets={shownHours}
        summary={(times) => `Busiest around ${times}.`}
        labelBars={false}
        isMounted={isMounted}
      />
    </div>
  );
}
