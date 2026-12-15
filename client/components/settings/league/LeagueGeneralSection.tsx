"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/components/auth/AccountContext";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";
import { LEGACY_LEAGUE_ID } from "@/lib/leaguePaths";
import { DeleteForm } from "../DeleteForm";
import { SettingsSection } from "../SettingsFrame";
import { setFlash } from "../flash";
import { Status } from "../parts";
import { deleteLeague, renameLeague } from "../settingsApi";
import { useLeagueSettings } from "./LeagueSettingsShell";

/**
 * League settings > General (#326): the league's name, and for site admins
 * deleting the league (never the legacy one), which lands on Site > Leagues.
 */
export default function LeagueGeneralSection() {
  const { id, name } = useLeagueSettings();
  const { user } = useAccount();
  const router = useRouter();
  const canDelete = !!user?.siteAdmin && id !== LEGACY_LEAGUE_ID;

  const remove = async (typed: string) => {
    await deleteLeague(id, typed);
    setFlash("site-leagues", `Deleted ${name}.`);
    router.push("/settings/site/leagues");
  };

  return (
    <SettingsSection title="General">
      <RenameForm />
      {canDelete && (
        <DeleteForm title="Delete league" name={name} busyLabel="Deleting…" onDelete={remove}>
          Deletes {name}, its seasons, matches, tournaments and players for good. Members keep their accounts.
        </DeleteForm>
      )}
    </SettingsSection>
  );
}

function RenameForm() {
  const { id, name, rename } = useLeagueSettings();
  const { refresh } = useAccount();
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setSaved(false);
    try {
      const league = await renameLeague(id, value);
      setError(null);
      setValue(league.name);
      rename(league.name);
      setSaved(true);
      // The header's league switcher shows the name from your memberships.
      await refresh();
    } catch (failure) {
      setError(errorMessage(failure));
      input.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="flex max-w-md flex-col gap-1.5">
        <label htmlFor="league-name" className="text-sm font-medium">
          League name
        </label>
        <Input
          ref={input}
          id="league-name"
          value={value}
          maxLength={60}
          autoComplete="off"
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
            setSaved(false);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "league-name-error" : undefined}
          className="lg:h-10 lg:text-sm"
        />
        <FieldError id="league-name-error" message={error} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="max-sm:w-full">
          {busy ? "Saving…" : "Save"}
        </Button>
        <Status message={saved ? "Saved" : null} />
      </div>
    </form>
  );
}
