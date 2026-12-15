"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAuthGate } from "@/components/auth/useAuthGate";
import { useLeagueApi } from "@/components/league/useLeague";
import { TOURNAMENT_FORMATS, bestOf, formatLabel } from "@/lib/tournamentSeries";
import type { Tournament, TournamentFormat, TournamentFormats, TournamentKind } from "@/lib/types";
import { Segmented } from "./Segmented";

/** The league's standard: best of 3 in the groups, 5 in the knockout, 7 in the final. */
export const STANDARD_FORMATS = (kind: TournamentKind): TournamentFormats =>
  kind === "groups" ? { group: "bo3", knockout: "bo5", final: "bo7" } : { knockout: "bo5", final: "bo7" };

const STAGES = [
  { key: "group", label: "Groups" },
  { key: "knockout", label: "Knockout" },
  { key: "final", label: "Final" },
] as const;

const lengthOptions = TOURNAMENT_FORMATS.map((f) => ({ value: f, label: `Bo${bestOf(f)}`, title: formatLabel(f) }));

/** "Bo3 groups · Bo5 knockout · Bo7 final". */
export function formatsSummary(formats: TournamentFormats): string {
  return STAGES.filter((s) => formats[s.key])
    .map((s) => `Bo${bestOf(formats[s.key]!)} ${s.label.toLowerCase()}`)
    .join(" · ");
}

/**
 * Series lengths: any length (picked per match) or one per stage. `value`
 * null means any length; switching to set lengths starts from the standard.
 */
export function SeriesLengthsFields({ kind, value, onChange }: { kind: TournamentKind; value: TournamentFormats | null; onChange: (value: TournamentFormats | null) => void }) {
  const set = (key: keyof TournamentFormats, format: TournamentFormat) => value && onChange({ ...value, [key]: format });
  return (
    <div className="space-y-3">
      <Segmented
        label="Series length"
        value={value ? "set" : "any"}
        onChange={(v) => onChange(v === "set" ? STANDARD_FORMATS(kind) : null)}
        options={[
          { value: "any", label: "Per match" },
          { value: "set", label: "Per stage" },
        ]}
      />
      {value ? (
        <div className="space-y-3">
          {STAGES.filter((s) => s.key !== "group" || kind === "groups").map((s) => (
            <div key={s.key} className="space-y-1">
              <span className="block text-sm text-muted-foreground">{s.label}</span>
              <Segmented label={`${s.label} series length`} value={value[s.key] ?? "bo3"} onChange={(f) => set(s.key, f as TournamentFormat)} options={lengthOptions} />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Picked when each result is recorded.</p>
      )}
    </div>
  );
}

/** The tournament page's button and dialog for changing a running tournament's series lengths. */
export function EditSeriesLengths({ tournament, onSaved }: { tournament: Tournament; onSaved: (t: Tournament) => void }) {
  const api = useLeagueApi();
  const { ensureAllowed, authHeaders } = useAuthGate();
  const kind = tournament.kind ?? "knockout";
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<TournamentFormats | null>(tournament.formats ?? null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!ensureAllowed("tournament.update")) return;
    setSaving(true);
    try {
      const response = await fetch(`${api}/tournaments/${tournament.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ formats: value }),
      });
      const data = (await response.json().catch(() => ({}))) as Tournament & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not save series lengths");
      toast.success("Series lengths saved");
      onSaved(data);
      setOpen(false);
    } catch (error) {
      toast.error("Could not save series lengths", { description: error instanceof Error ? error.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        className="h-11 lg:h-10"
        onClick={() => {
          setValue(tournament.formats ?? null);
          setOpen(true);
        }}
      >
        Series length
      </Button>
      {open && (
        <Dialog open onOpenChange={(next) => !next && !saving && setOpen(false)}>
          <DialogContent className="w-[calc(100%-2rem)] max-w-md space-y-4 p-6">
            <DialogTitle>Series length</DialogTitle>
            <SeriesLengthsFields kind={kind} value={value} onChange={setValue} />
            <p className="text-sm text-muted-foreground">Results already recorded keep their length.</p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" className="h-11 sm:h-10" onClick={() => setOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button className="h-11 sm:h-10" onClick={save} disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
