"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/components/auth/formErrors";
import { SettingsSection } from "../SettingsFrame";
import { ConfirmRow, CopyButton, HELP, Status, SubHeading, useConfirm } from "../parts";
import { fetchInvite, rotateInvite, type LeagueInvite } from "../settingsApi";
import { useLeagueSettings } from "./LeagueSettingsShell";

const COPY_ID = "invite-copy";

/**
 * League settings > Invite code (#326): the code with Copy, and getting a new
 * one after a confirm, which moves focus to Copy. The legacy league shows the
 * shared access code until it gets a code of its own.
 */
export default function LeagueInviteSection() {
  const { id, name } = useLeagueSettings();
  const [invite, setInvite] = useState<LeagueInvite | null>(null);
  const [status, setStatus] = useState<{ message: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm<"rotate">();
  // Counts new codes; focus moves to Copy once the new code (and its remounted Copy) has rendered.
  const [rotations, setRotations] = useState(0);

  useEffect(() => {
    if (rotations > 0) document.getElementById(COPY_ID)?.focus();
  }, [rotations]);

  useEffect(() => {
    let live = true;
    fetchInvite(id)
      .then((loaded) => live && setInvite(loaded))
      .catch((failure: unknown) => live && setStatus({ message: errorMessage(failure), error: true }));
    return () => {
      live = false;
    };
  }, [id]);

  const rotate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      setInvite(await rotateInvite(id));
      confirm.done();
      setStatus({ message: "New code ready. The old one no longer works.", error: false });
      setRotations((count) => count + 1);
    } catch (failure) {
      confirm.cancel();
      setStatus({ message: errorMessage(failure), error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsSection title="Invite code">
      <p className={HELP}>Anyone with this code can join {name} as a member.</p>
      {invite === null ? (
        !status?.error && <p className="text-muted-foreground">Loading…</p>
      ) : invite.inviteCode ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-card p-4 text-card-foreground">
          <span className="min-w-0 font-stats text-2xl break-all">{invite.inviteCode}</span>
          <div className="ml-auto">
            <CopyButton key={invite.inviteCode} id={COPY_ID} text={invite.inviteCode} label="Copy invite code" variant="outline" size="default" />
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">{name} has no invite code yet.</p>
      )}
      {invite?.sharedCode && (
        <p className={HELP}>This is also the access code for recording matches. A new code gives {name} its own, and the access code no longer joins it.</p>
      )}
      <Status message={status?.message ?? null} error={status?.error} />
      <SubHeading>Get a new code</SubHeading>
      <p className={HELP}>The old code stops working at once. People already in the league stay.</p>
      {/* Hidden, not unmounted, while the confirm is open, so Cancel can return focus to it. */}
      <div hidden={confirm.open === "rotate"}>
        <Button variant="outline" className="max-sm:w-full" onClick={(event) => confirm.ask("rotate", event.currentTarget)}>
          Get a new code
        </Button>
      </div>
      {confirm.open === "rotate" && (
        <ConfirmRow action="Get a new code" onConfirm={() => void rotate()} onCancel={confirm.cancel} busy={busy} busyAction="Getting a code…">
          Get a new code? The old one stops working at once.
        </ConfirmRow>
      )}
    </SettingsSection>
  );
}
