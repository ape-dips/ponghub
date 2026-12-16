"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/components/auth/AccountContext";
import { errorMessage } from "@/components/auth/formErrors";
import type { AccountMembership, AccountUser } from "@/components/auth/accountApi";
import { cn } from "@/lib/utils";
import { SettingsSection } from "./SettingsFrame";
import { useFlash } from "./flash";
import { focusSectionHeading } from "./focus";
import { leagueSettingsHref } from "./sections";
import JoinLeagueForm from "./JoinLeagueForm";
import { Badge, ConfirmRow, Reason, Row, RowActions, RowList, RowText, Status, SubHeading, useConfirm } from "./parts";
import { fetchAccountDetails, leaveLeague } from "./settingsApi";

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
      <SubHeading>Join a league</SubHeading>
      <JoinLeagueForm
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
