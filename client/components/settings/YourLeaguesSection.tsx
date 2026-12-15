"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/components/auth/AccountContext";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";
import type { AccountMembership, AccountUser } from "@/components/auth/accountApi";
import { cn } from "@/lib/utils";
import { SettingsSection } from "./SettingsFrame";
import { useFlash } from "./flash";
import { focusSectionHeading } from "./focus";
import { leagueHome, leagueSettingsHref } from "./sections";
import { Badge, ConfirmRow, Reason, Row, RowActions, RowList, RowText, Status, SubHeading, useConfirm } from "./parts";
import { fetchAccountDetails, joinLeague, leaveLeague } from "./settingsApi";


/**
 * Settings > Your leagues (#325): your leagues with your role, a way to their
 * settings for admins, Leave (not while you're a league's only admin), and
 * joining another with an invite code.
 */
export default function YourLeaguesSection() {
  const { user, refresh } = useAccount();
  // "You're now a member of Harstad." after making yourself a member in its settings (#326).
  const flash = useFlash("your-leagues");
  const [soleAdminOf, setSoleAdminOf] = useState<string[]>([]);
  const [status, setStatus] = useState<{ message: string; error: boolean } | null>(flash ? { message: flash, error: false } : null);
  const [joined, setJoined] = useState<string | null>(null);

  const loadDetails = useCallback(async () => {
    const details = await fetchAccountDetails().catch(() => null);
    if (details) setSoleAdminOf(details.soleAdminOf);
  }, []);

  useEffect(() => {
    if (!flash) return;
    focusSectionHeading();
    // Your role changed on another page: show it here and in the header.
    void refresh();
  }, [flash, refresh]);

  useEffect(() => {
    let live = true;
    fetchAccountDetails()
      .then((details) => live && setSoleAdminOf(details.soleAdminOf))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (!user) return null;

  const changed = async () => {
    await refresh();
    await loadDetails();
  };

  return (
    <SettingsSection title="Your leagues">
      <Status message={status?.message ?? null} error={status?.error} />
      {user.memberships.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          You&apos;re not in a league yet. Ask someone in one for its invite code.
        </p>
      ) : (
        <RowList>
          {user.memberships.map((league) => (
            <LeagueRow
              key={league.leagueId}
              user={user}
              league={league}
              soleAdmin={soleAdminOf.includes(league.leagueId)}
              highlighted={joined === league.leagueId}
              onLeft={async () => {
                setJoined(null);
                setStatus({ message: `You left ${league.name}.`, error: false });
                await changed();
                focusSectionHeading();
              }}
              onError={(message) => setStatus({ message, error: true })}
            />
          ))}
        </RowList>
      )}
      <JoinForm
        user={user}
        onJoined={async (leagueId) => {
          setStatus(null);
          setJoined(leagueId);
          await changed();
        }}
      />
    </SettingsSection>
  );
}

function LeagueRow({
  user,
  league,
  soleAdmin,
  highlighted,
  onLeft,
  onError,
}: {
  user: AccountUser;
  league: AccountMembership;
  soleAdmin: boolean;
  highlighted: boolean;
  onLeft: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const confirm = useConfirm<"leave">();
  const reasonId = `sole-admin-${league.leagueId}`;
  const isAdmin = league.role === "admin";
  const settingsHref = isAdmin || user.siteAdmin ? leagueSettingsHref(league.leagueId) : null;

  const leave = async () => {
    try {
      await leaveLeague(league.leagueId, user.id);
      confirm.done();
      await onLeft();
    } catch (failure) {
      confirm.cancel();
      onError(errorMessage(failure));
    }
  };

  return (
    <Row className={cn(highlighted && "bg-primary/10")}>
      <RowText title={league.name} badge={<Badge tone={isAdmin ? "primary" : "muted"}>{isAdmin ? "Admin" : "Member"}</Badge>} />
      <RowActions>
        {settingsHref && (
          <Button asChild size="sm" variant="outline">
            <Link href={settingsHref} aria-label={`Settings for ${league.name}`}>
              Settings
            </Link>
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Leave ${league.name}`}
          aria-disabled={soleAdmin || undefined}
          aria-describedby={soleAdmin ? reasonId : undefined}
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          onClick={(event) => !soleAdmin && confirm.ask("leave", event.currentTarget)}
        >
          Leave
        </Button>
      </RowActions>
      {soleAdmin && <Reason id={reasonId}>You&apos;re its only admin. Make someone else admin before you leave.</Reason>}
      {confirm.open === "leave" && (
        <ConfirmRow action="Leave" onConfirm={() => void leave()} onCancel={confirm.cancel}>
          Leave {league.name}? Your matches stay in its history.
        </ConfirmRow>
      )}
    </Row>
  );
}

function JoinForm({ user, onJoined }: { user: AccountUser; onJoined: (leagueId: string) => Promise<void> }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ league: AccountMembership; already: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const goTo = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (result) goTo.current?.focus();
  }, [result]);

  const join = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const league = await joinLeague(code);
      const already = user.memberships.some((m) => m.leagueId === league.leagueId);
      setError(null);
      setCode("");
      await onJoined(league.leagueId);
      setResult({ league, already });
    } catch (failure) {
      setResult(null);
      setError(errorMessage(failure));
      input.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SubHeading>Join a league</SubHeading>
      <form onSubmit={join} noValidate className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-48 flex-[0_1_18rem] flex-col gap-1.5 max-sm:flex-auto">
          <label htmlFor="join-code" className="text-sm font-medium">
            Invite code
          </label>
          <Input
            ref={input}
            id="join-code"
            value={code}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => setCode(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "join-code-error" : undefined}
            className="font-stats lg:h-10 lg:text-sm"
          />
          <FieldError id="join-code-error" message={error} />
        </div>
        <Button type="submit" className="max-sm:w-full sm:mt-7">
          {busy ? "Joining…" : "Join"}
        </Button>
      </form>
      {result && (
        <div className="flex max-w-xl flex-wrap items-center gap-3 rounded-lg bg-muted px-3 py-2.5 text-sm">
          <p role="status">{result.already ? `You're already in ${result.league.name}.` : `Joined ${result.league.name}.`}</p>
          <Button asChild size="sm" variant="outline">
            <Link ref={goTo} href={leagueHome(result.league.leagueId)}>
              Go to {result.league.name}
            </Link>
          </Button>
        </div>
      )}
    </>
  );
}
