"use client";

import type { Tournament } from "@/lib/types";
import { NB } from "../copy";
import { GroupTable } from "../GroupStage";

/**
 * The final group tables beside the knockout, compact: who came where, and
 * who went through. Two columns (one for a single group), zoomed like the
 * bracket so the names match its size.
 */
export function GroupResults({ tournament, names, zoom, heading }: { tournament: Tournament; names: Map<number, string>; zoom: number; heading: string }) {
  const groups = tournament.groups ?? [];
  return (
    <section aria-labelledby="display-group-results" className="flex flex-col gap-4">
      <h2 id="display-group-results" className={heading}>Gruppespill</h2>
      <div style={{ zoom }} className={`grid content-start gap-x-5 gap-y-4 ${groups.length > 1 ? "grid-cols-[repeat(2,19rem)]" : "grid-cols-[19rem]"}`}>
        {groups.map((group) => (
          <div key={group.id} className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{NB.groupName(group)}</h3>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <GroupTable tournament={tournament} group={group} names={names} compact />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
