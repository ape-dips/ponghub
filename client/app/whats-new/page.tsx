import type { Metadata } from "next";
import PageWrapper from "@/components/PageWrapper";
import { groupByMonth, type ChangeKind } from "@/lib/changelog";
import { formatDate } from "@/lib/dates";
import { loadChangelog } from "@/lib/server/changelog";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "What's New | PongHub",
};

const KIND: Record<ChangeKind, { label: string; className: string }> = {
  new: { label: "New", className: "bg-highlight/15 text-highlight" },
  fix: { label: "Fix", className: "bg-muted text-muted-foreground" },
};

/** What changed, month by month: the feat and fix PRs merged into main (lib/changelog.ts). */
export default function WhatsNewPage() {
  const months = groupByMonth(loadChangelog());
  return (
    <PageWrapper title="What's New" className="max-w-3xl">
      {months.length === 0 ? (
        <p className="text-muted-foreground">No changes listed yet.</p>
      ) : (
        <div className="flex flex-col gap-8">
          {months.map(({ month, label, entries }) => (
            <section key={month} aria-labelledby={`changes-${month}`}>
              <h2 id={`changes-${month}`} className="mb-1 text-lg font-semibold">
                {label}
              </h2>
              <ul className="divide-y divide-border">
                {entries.map((entry) => (
                  <li key={entry.sha} className="flex flex-col gap-1 py-3">
                    <p className="break-words">
                      <span
                        className={cn(
                          "mr-2 inline-block rounded px-1.5 py-0.5 align-[0.1em] text-xs font-medium",
                          KIND[entry.kind].className,
                        )}
                      >
                        {KIND[entry.kind].label}
                      </span>
                      {entry.area && <span className="font-semibold">{entry.area}: </span>}
                      {entry.text}
                    </p>
                    <p className="text-sm text-muted-foreground">{formatDate(entry.date, "UTC")}</p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </PageWrapper>
  );
}
