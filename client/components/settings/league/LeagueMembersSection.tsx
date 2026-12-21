"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAccount } from "@/components/auth/AccountContext";
import { errorMessage } from "@/components/auth/formErrors";
import { SettingsSection } from "../SettingsFrame";
import { setFlash } from "../flash";
import { focusSectionHeading } from "../focus";
import { HELP, RowList, Status, useConfirm } from "../parts";
import {
  createMemberPlayer,
  fetchLeaguePlayers,
  fetchMembers,
  linkMemberPlayer,
  removeMember,
  setMemberRole,
  unlinkMemberPlayer,
  type LeagueMember,
} from "../settingsApi";
import { MemberRow, removeButton, roleButton, type Role, type RowMessage } from "./MemberRow";
import { PlayerLinkPanel, linkButton } from "./PlayerLinkPanel";
import { SameNameLinks } from "./SameNameLinks";
import type { Player } from "@/lib/types";
import { useLeagueSettings } from "./LeagueSettingsShell";

const focusLater = (selector: string) => setTimeout(() => document.querySelector<HTMLElement>(selector)?.focus());
const people = (count: number) => (count === 1 ? "person" : "people");
const roleName = (role: Role) => (role === "admin" ? "an admin" : "a member");

/**
 * League settings > Members (#326): everyone in the league with a role select
 * and Remove. A role change says what happened, with Undo; a league always
 * keeps an admin; making yourself a member asks first and, unless you're a site
 * admin, takes you to Your leagues. Removing moves focus to the next row.
 * Link player (#332) opens a panel under the row to pick the member's player;
 * Unlink (#343) asks, then leaves the member with no player and focus on Link player.
 * Link people to players with the same name (#340) reviews every exact-name pair at once.
 */
export default function LeagueMembersSection() {
  const { id: leagueId, name: leagueName } = useLeagueSettings();
  const { user, refresh } = useAccount();
  const router = useRouter();
  const [members, setMembers] = useState<LeagueMember[] | null>(null);
  const [status, setStatus] = useState<{ message: string; error: boolean } | null>(null);
  const [rowMessage, setRowMessage] = useState<RowMessage | null>(null);
  const [busy, setBusy] = useState(false);
  // The role being saved, shown in its row until the server answers; other changes wait for it.
  const [pending, setPending] = useState<{ userId: string; role: Role } | null>(null);
  // "remove:<userId>", "unlink:<userId>" or "demote".
  const confirm = useConfirm<string>();
  const [players, setPlayers] = useState<Player[] | null>(null);
  // The member whose link panel is open, what it's saving, and why the last try was refused.
  const [linking, setLinking] = useState<{ userId: string; error: string | null; saving?: "link" | "create" } | null>(null);

  useEffect(() => {
    let live = true;
    fetchMembers(leagueId)
      .then((list) => live && setMembers(list))
      .catch((failure: unknown) => live && setStatus({ message: errorMessage(failure), error: true }));
    fetchLeaguePlayers(leagueId)
      .then((list) => live && setPlayers(list))
      .catch((failure: unknown) => live && setStatus({ message: errorMessage(failure), error: true }));
    return () => {
      live = false;
    };
  }, [leagueId]);

  if (!user) return null;
  const admins = members?.filter((m) => m.role === "admin").length ?? 0;
  const replace = (changed: LeagueMember) => setMembers((list) => list?.map((m) => (m.userId === changed.userId ? changed : m)) ?? null);

  const applyRole = async (member: LeagueMember, role: Role, undo?: Role) => {
    setBusy(true);
    setPending({ userId: member.userId, role });
    try {
      const { member: changed } = await setMemberRole(leagueId, member.userId, role);
      replace(changed);
      const you = member.userId === user.id;
      setRowMessage({ userId: member.userId, message: you ? `You're now ${roleName(role)}.` : `${member.name} is now ${roleName(role)}.`, error: false, undo });
      if (you) await refresh();
      return true;
    } catch (failure) {
      setRowMessage({ userId: member.userId, message: errorMessage(failure), error: true });
      return false;
    } finally {
      setBusy(false);
      setPending(null);
      focusLater(roleButton(member.userId));
    }
  };

  /** Returns true when a confirm opens and takes focus. */
  const changeRole = (member: LeagueMember, role: Role, trigger: HTMLButtonElement) => {
    // The last admin's Member is disabled; the server refuses it too.
    if (busy || role === member.role || (member.role === "admin" && admins === 1)) return false;
    setStatus(null);
    setRowMessage(null);
    confirm.done();
    if (member.userId === user.id && role === "member") {
      confirm.ask("demote", trigger);
      return true;
    }
    void applyRole(member, role, member.userId === user.id ? undefined : member.role);
    return false;
  };

  const demote = async (member: LeagueMember) => {
    confirm.done();
    if (user.siteAdmin) {
      await applyRole(member, "member");
      return;
    }
    setBusy(true);
    try {
      await setMemberRole(leagueId, member.userId, "member");
      // Your leagues reloads your memberships when it shows this.
      setFlash("your-leagues", `You're now a member of ${leagueName}.`);
      router.push("/settings/leagues");
    } catch (failure) {
      setBusy(false);
      setRowMessage({ userId: member.userId, message: errorMessage(failure), error: true });
      focusLater(roleButton(member.userId));
    }
  };

  const closeLink = (userId: string) => {
    setLinking(null);
    focusLater(linkButton(userId));
  };

  /** Links the member to `player`, or with none gives them a new player. */
  const savePlayer = async (member: LeagueMember, player?: Player) => {
    setBusy(true);
    setLinking({ userId: member.userId, error: null, saving: player ? "link" : "create" });
    try {
      const { member: changed } = player
        ? await linkMemberPlayer(leagueId, member.userId, player.id)
        : await createMemberPlayer(leagueId, member.userId);
      replace(changed);
      // The player made at join may be gone, the linked one renamed, or a new one made.
      setPlayers(await fetchLeaguePlayers(leagueId).catch(() => players));
      const name = changed.player?.name ?? member.name;
      const renamed = player && player.name !== name ? `, now named ${name}` : "";
      setRowMessage({ userId: member.userId, message: player ? `Linked to ${player.name}${renamed}.` : `Created the player ${name}.`, error: false });
      closeLink(member.userId);
    } catch (failure) {
      setLinking({ userId: member.userId, error: errorMessage(failure) });
    } finally {
      setBusy(false);
    }
  };

  /** After linking people in one go (#340): the players made at join may be gone and the linked ones renamed, and a refused pair means the lists were out of date. */
  const applyLinks = async () => {
    const [list, linked] = await Promise.all([fetchMembers(leagueId).catch(() => members), fetchLeaguePlayers(leagueId).catch(() => players)]);
    setMembers(list);
    setPlayers(linked);
  };

  const unlink = async (member: LeagueMember) => {
    setBusy(true);
    try {
      const { member: changed } = await unlinkMemberPlayer(leagueId, member.userId);
      confirm.done();
      replace(changed);
      // The player is renamed back to its name from before the link.
      const list = await fetchLeaguePlayers(leagueId).catch(() => players);
      setPlayers(list);
      const restored = list?.find((p) => p.id === member.player?.id)?.name ?? member.player?.name;
      setRowMessage({ userId: member.userId, message: `Unlinked ${restored}.`, error: false });
      focusLater(linkButton(member.userId));
    } catch (failure) {
      confirm.cancel();
      setRowMessage({ userId: member.userId, message: errorMessage(failure), error: true });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (member: LeagueMember) => {
    if (!members) return;
    setBusy(true);
    try {
      await removeMember(leagueId, member.userId);
      confirm.done();
      const index = members.findIndex((m) => m.userId === member.userId);
      const rest = members.filter((m) => m.userId !== member.userId);
      const next = rest[index] ?? rest[index - 1];
      setMembers(rest);
      setRowMessage(null);
      setStatus({ message: `Removed ${member.name} from ${leagueName}.`, error: false });
      if (!next) setTimeout(focusSectionHeading);
      else focusLater(next.userId === user.id ? roleButton(next.userId) : removeButton(next.userId));
    } catch (failure) {
      confirm.cancel();
      setRowMessage({ userId: member.userId, message: errorMessage(failure), error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsSection title="Members">
      {members && (
        <p className={HELP}>
          <span className="font-stats">{members.length}</span> {people(members.length)}. Admins change players, tournaments and these settings. Members record
          matches. Each person plays as one of the league&apos;s players.
        </p>
      )}
      <Status message={status?.message ?? null} error={status?.error} />
      {members && (
        <SameNameLinks leagueId={leagueId} members={members} players={players} busy={busy} onSaving={setBusy} onApplied={applyLinks} />
      )}
      {members === null ? (
        !status?.error && <p className="text-muted-foreground">Loading…</p>
      ) : (
        <RowList>
          {members.map((member) => {
            const you = member.userId === user.id;
            const open =
              confirm.open === `remove:${member.userId}`
                ? "remove"
                : confirm.open === `unlink:${member.userId}`
                  ? "unlink"
                  : you && confirm.open === "demote"
                    ? "demote"
                    : null;
            return (
              <MemberRow
                key={member.userId}
                member={member}
                you={you}
                lastAdmin={member.role === "admin" && admins === 1}
                pending={pending?.userId === member.userId ? pending.role : null}
                message={rowMessage?.userId === member.userId ? rowMessage : null}
                confirming={open}
                leagueName={leagueName}
                youKeepSettings={user.siteAdmin}
                busy={busy}
                onRole={(role, trigger) => changeRole(member, role, trigger)}
                onUndo={(role) => {
                  if (busy) return;
                  setRowMessage(null);
                  void applyRole(member, role);
                }}
                onAskRemove={(button) => {
                  setStatus(null);
                  setRowMessage(null);
                  confirm.ask(`remove:${member.userId}`, button);
                }}
                onRemove={() => void remove(member)}
                onAskUnlink={(button) => {
                  if (busy) return;
                  setLinking(null);
                  setStatus(null);
                  setRowMessage(null);
                  confirm.ask(`unlink:${member.userId}`, button);
                }}
                onUnlink={() => void unlink(member)}
                onDemote={() => void demote(member)}
                onCancel={confirm.cancel}
                linking={linking?.userId === member.userId}
                onAskLink={() => {
                  if (busy) return;
                  confirm.done();
                  setStatus(null);
                  setRowMessage(null);
                  if (linking?.userId === member.userId) closeLink(member.userId);
                  else setLinking({ userId: member.userId, error: null });
                }}
              >
                {linking?.userId === member.userId && (
                  <PlayerLinkPanel
                    member={member}
                    members={members}
                    players={players}
                    error={linking.error}
                    busy={linking.saving ?? null}
                    onLink={(player) => void savePlayer(member, player)}
                    onCreate={() => void savePlayer(member)}
                    onCancel={() => closeLink(member.userId)}
                  />
                )}
              </MemberRow>
            );
          })}
        </RowList>
      )}
      <p className={`${HELP} text-pretty`}>
        New people join with the{" "}
        <Link href={`/league/${encodeURIComponent(leagueId)}/settings/invite`} className="underline underline-offset-2 hover:text-foreground">
          invite code
        </Link>
        . To leave, go to{" "}
        <Link href="/settings/leagues" className="underline underline-offset-2 hover:text-foreground">
          Your leagues
        </Link>
        .
      </p>
    </SettingsSection>
  );
}
