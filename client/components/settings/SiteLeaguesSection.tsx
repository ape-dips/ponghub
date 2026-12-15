"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/components/auth/AccountContext";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";
import { formatDate } from "@/lib/dates";
import { SiteAdminsOnly } from "./PersonalSettingsShell";
import { SettingsSection } from "./SettingsFrame";
import { leagueSettingsHref } from "./sections";
import { useFlash } from "./flash";
import { focusSectionHeading } from "./focus";
import { CopyButton, HELP, Status, SubHeading } from "./parts";
import { createLeague, fetchLeagues, type CreatedLeague, type LeagueRow } from "./settingsApi";

/** Where a league's row goes: its settings (#326). */
const leagueLink = (league: { id: string; name: string }) => ({
  href: leagueSettingsHref(league.id),
  label: `Settings for ${league.name}`,
  text: "Settings",
});
// The legacy league predates the registry, so it has no date: an en dash in the table, nothing on phones.
const created = (league: LeagueRow) => (league.createdAt ? formatDate(league.createdAt) : null);
const members = (count: number) => (count === 1 ? "1 member" : `${count} members`);

/** Settings > Site > Leagues (#325): every league on the site, and creating one. */
export default function SiteLeaguesSection() {
  return (
    <SettingsSection title="Leagues">
      <SiteAdminsOnly>
        <Leagues />
      </SiteAdminsOnly>
    </SettingsSection>
  );
}

function Leagues() {
  const { refresh } = useAccount();
  // "Deleted Harstad." after deleting a league in its settings (#326).
  const flash = useFlash("site-leagues");
  const [leagues, setLeagues] = useState<LeagueRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!flash) return;
    focusSectionHeading();
    // The league is gone from your memberships too, and so from the header.
    void refresh();
  }, [flash, refresh]);

  const load = useCallback(async () => {
    try {
      setLeagues(await fetchLeagues());
      setLoadError(null);
    } catch (failure) {
      setLoadError(errorMessage(failure));
    }
  }, []);

  useEffect(() => {
    let live = true;
    fetchLeagues()
      .then((list) => live && setLeagues(list))
      .catch((failure: unknown) => live && setLoadError(errorMessage(failure)));
    return () => {
      live = false;
    };
  }, []);

  return (
    <>
      <Status message={loadError ?? flash} error={!!loadError} />
      {!leagues && !loadError && <p className={HELP}>Loading…</p>}
      {leagues && <LeagueList leagues={leagues} />}
      <CreateLeague onCreated={load} />
    </>
  );
}

function LeagueList({ leagues }: { leagues: LeagueRow[] }) {
  return (
    <>
      <table className="w-full overflow-hidden rounded-xl border border-border bg-card text-sm text-card-foreground max-lg:hidden">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th scope="col" className="px-4 py-2.5 font-medium">League</th>
            <th scope="col" className="px-4 py-2.5 text-right font-medium">Members</th>
            <th scope="col" className="px-4 py-2.5 font-medium">Created</th>
            <th scope="col" className="px-4 py-2.5"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {leagues.map((league) => (
            <tr key={league.id}>
              <th scope="row" className="px-4 py-2.5 text-left font-medium break-words">{league.name}</th>
              <td className="px-4 py-2.5 text-right font-stats tabular-nums">{league.members}</td>
              <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                {created(league) ?? (
                  <>
                    <span aria-hidden="true">–</span>
                    <span className="sr-only">Not recorded</span>
                  </>
                )}
              </td>
              <td className="px-4 py-2.5 text-right">
                <Button asChild size="sm" variant="outline">
                  <Link href={leagueLink(league).href} aria-label={leagueLink(league).label}>
                    {leagueLink(league).text}
                  </Link>
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground lg:hidden">
        {leagues.map((league) => (
          <li key={league.id}>
            <Link
              href={leagueLink(league).href}
              className="flex min-h-14 items-center gap-3 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium break-words">{league.name}</span>
                {league.createdAt && <span className="block text-sm text-muted-foreground">Created {created(league)}</span>}
              </span>
              <span className="text-sm whitespace-nowrap text-muted-foreground">{members(league.members)}</span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function CreateLeague({ onCreated }: { onCreated: () => Promise<void> }) {
  const { refresh } = useAccount();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<CreatedLeague | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const open = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (made) open.current?.focus();
  }, [made]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) {
      setError("Enter a name for the league");
      input.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const league = await createLeague(name.trim());
      setError(null);
      setName("");
      await Promise.all([onCreated(), refresh()]);
      setMade(league);
    } catch (failure) {
      setMade(null);
      setError(errorMessage(failure));
      input.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SubHeading>Create a league</SubHeading>
      <form onSubmit={submit} noValidate className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-48 flex-[0_1_20rem] flex-col gap-1.5 max-sm:flex-auto">
          <label htmlFor="league-name" className="text-sm font-medium">
            Name
          </label>
          <Input
            ref={input}
            id="league-name"
            value={name}
            maxLength={60}
            autoComplete="off"
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "league-name-error" : undefined}
            className="lg:h-10 lg:text-sm"
          />
          <FieldError id="league-name-error" message={error} />
        </div>
        <Button type="submit" className="max-sm:w-full sm:mt-7">
          <Plus aria-hidden />
          {busy ? "Creating…" : "Create league"}
        </Button>
      </form>
      {made && (
        <div className="flex max-w-xl flex-wrap items-center gap-3 rounded-lg bg-muted px-3 py-2.5 text-sm">
          <p role="status" className="min-w-0 flex-1 basis-56">
            Created {made.name}. You&apos;re its admin. Invite code: <span className="font-stats">{made.inviteCode}</span>
          </p>
          <CopyButton text={made.inviteCode} label="Copy invite code" />
          <Button asChild size="sm" variant="outline">
            <Link ref={open} href={leagueSettingsHref(made.id)}>
              Open its settings
            </Link>
          </Button>
        </div>
      )}
    </>
  );
}
