import { cn } from "@/lib/utils";

/** A swatch and a name, for the legend above the chart. */
export default function ChartLegendItem({ swatch, name }: { swatch: string; name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className={cn("h-0.5 w-5 shrink-0 rounded-full", swatch)} aria-hidden="true" />
      <span className="truncate" title={name}>
        {name}
      </span>
    </span>
  );
}
