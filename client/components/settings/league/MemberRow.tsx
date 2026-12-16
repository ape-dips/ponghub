"use client";

import { useRef, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LAST_ADMIN_MESSAGE } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { ConfirmRow, Reason, Row, RowActions, RowText, Status } from "../parts";
import type { LeagueMember } from "../settingsApi";
import { playerDetail } from "./PlayerLinkPanel";

// One person in League settings > Members (#326): their role as a menu button,
// and Remove with an inline confirm. A menu rather than a native select, so the
// arrow keys only move through the roles and Enter picks one (a closed select
// changes, and here would save, on every arrow press). Your own row has no Remove
// (you leave from Your leagues), and making yourself a member asks first. A
// league's last admin can't become a member or be removed, and both say why.
// Unlink (#343) undoes a member's link to a player, with the same inline confirm.

export type Role = LeagueMember["role"];
/** What just happened in a row: a role change with its Undo, or why it was refused. */
export type RowMessage = { userId: string; message: string; error: boolean; undo?: Role };

// Selectors, not ids, for the role button: Radix labels the menu with the id it gives its trigger.
export const roleButton = (userId: string) => `[data-role-for="${CSS.escape(userId)}"]`;
export const removeButton = (userId: string) => `[data-remove-for="${CSS.escape(userId)}"]`;

export const LAST_ADMIN = LAST_ADMIN_MESSAGE;

const ROLE_LABEL: Record<Role, string> = { admin: "Admin", member: "Member" };
const WIDE_ENOUGH = "w-28 justify-between max-lg:h-11";

export function MemberRow({
  member,
  you,
  lastAdmin,
  pending,
  message,
  confirming,
  leagueName,
  youKeepSettings,
  busy,
  onRole,
  onUndo,
  onAskRemove,
  onRemove,
  onDemote,
  onCancel,
  onAskLink,
  onAskUnlink,
  onUnlink,
  linking,
  children,
}: {
  member: LeagueMember;
  you: boolean;
  lastAdmin: boolean;
  /** The role being saved, shown until the server answers. */
  pending: Role | null;
  message: RowMessage | null;
  confirming: "remove" | "demote" | "unlink" | null;
  leagueName: string;
  /** You're a site admin, so making yourself a member keeps you on this page. */
  youKeepSettings: boolean;
  busy: boolean;
  /** Returns true when focus moves elsewhere (a confirm opens), so the menu doesn't return it to the button. */
  onRole: (role: Role, trigger: HTMLButtonElement) => boolean;
  onUndo: (role: Role) => void;
  onAskRemove: (button: HTMLButtonElement) => void;
  onRemove: () => void;
  onDemote: () => void;
  onCancel: () => void;
  /** Opens the panel that links the member to a player (#332). */
  onAskLink: () => void;
  /** Asks before unlinking the member's player (#343). */
  onAskUnlink: (button: HTMLButtonElement) => void;
  onUnlink: () => void;
  /** The link panel is open, below the row (`children`). */
  linking: boolean;
  children?: ReactNode;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const focusMoves = useRef(false);
  const reasonId = `last-admin-${member.userId}`;
  const describedBy = lastAdmin ? reasonId : undefined;
  const shown = pending ?? member.role;
  return (
    <Row>
      <div className="min-w-40 flex-1">
        <RowText
          title={
            <>
              {member.name}
              {you && <span className="font-normal text-muted-foreground"> (you)</span>}
            </>
          }
          detail={member.email ?? "Signs in with GitHub"}
        />
        {/* The member's player (#332) and its action, together on one line. */}
        <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <span>{playerDetail(member)}</span>
          <Button
            data-link-for={member.userId}
            size="sm"
            variant="link"
            aria-label={`${member.player ? "Change player" : "Link player"} for ${you ? "yourself" : member.name}`}
            aria-expanded={linking}
            // Highlighted only where a player is missing, so the names stay the loudest thing.
            className={cn("h-8 px-1 underline max-lg:h-11", member.player && "text-muted-foreground hover:text-foreground")}
            onClick={onAskLink}
          >
            {member.player ? "Change player" : "Link player"}
          </Button>
          {member.player && (
            <Button
              data-unlink-for={member.userId}
              size="sm"
              variant="link"
              aria-label={`Unlink ${you ? "your" : `${member.name}'s`} player`}
              aria-expanded={confirming === "unlink"}
              className="h-8 px-1 text-muted-foreground underline hover:text-foreground max-lg:h-11"
              onClick={(event) => onAskUnlink(event.currentTarget)}
            >
              Unlink
            </Button>
          )}
        </div>
      </div>
      <RowActions>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              ref={trigger}
              data-role-for={member.userId}
              variant="outline"
              size="sm"
              aria-label={`Role for ${member.name}: ${ROLE_LABEL[shown]}`}
              aria-describedby={describedBy}
              aria-busy={pending ? true : undefined}
              className={WIDE_ENOUGH}
            >
              {ROLE_LABEL[shown]}
              <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            collisionPadding={8}
            // No closing animation: while one runs, the menu is still mounted and swallows a quick reopen.
            className="w-40 p-1.5 data-[state=closed]:animate-none!"
            onCloseAutoFocus={(event) => {
              if (!focusMoves.current) return;
              focusMoves.current = false;
              event.preventDefault();
            }}
          >
            <DropdownMenuRadioGroup
              value={shown}
              onValueChange={(role) => {
                if (trigger.current) focusMoves.current = onRole(role as Role, trigger.current);
              }}
            >
              <DropdownMenuRadioItem value="admin">Admin</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="member" disabled={lastAdmin}>
                Member
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {you ? (
          // Holds Remove's place on your own row, so every role button lines up.
          <span aria-hidden className={cn(buttonVariants({ size: "sm", variant: "ghost" }), "invisible max-lg:h-11")}>
            Remove
          </span>
        ) : (
          <Button
            data-remove-for={member.userId}
            size="sm"
            variant="ghost"
            aria-label={`Remove ${member.name}`}
            aria-describedby={describedBy}
            aria-disabled={lastAdmin || undefined}
            aria-expanded={confirming === "remove"}
            className="max-lg:h-11"
            onClick={(event) => {
              if (!lastAdmin) onAskRemove(event.currentTarget);
            }}
          >
            Remove
          </Button>
        )}
      </RowActions>
      {lastAdmin && <Reason id={reasonId}>{LAST_ADMIN}</Reason>}
      {/* Always mounted, so screen readers hear the message when it arrives. */}
      <div className={message || pending ? "flex w-full flex-wrap items-center gap-x-3 gap-y-1" : "contents"}>
        <Status message={pending ? "Saving…" : (message?.message ?? null)} error={!pending && message?.error} />
        {!pending && message?.undo && (
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Undo: make ${you ? "yourself" : member.name} ${message.undo === "admin" ? "an admin" : "a member"} again`}
            className="max-lg:h-11"
            onClick={() => onUndo(message.undo!)}
          >
            Undo
          </Button>
        )}
      </div>
      {children}
      {confirming === "remove" && (
        <ConfirmRow action="Remove" busyAction="Removing…" onConfirm={onRemove} onCancel={onCancel} busy={busy}>
          Remove {member.name} from {leagueName}? Their matches stay, and they can rejoin with the invite code.
        </ConfirmRow>
      )}
      {confirming === "unlink" && member.player && (
        <ConfirmRow action="Unlink" busyAction="Unlinking…" onConfirm={onUnlink} onCancel={onCancel} busy={busy} danger={false}>
          {unlinkQuestion(member, you)}
        </ConfirmRow>
      )}
      {confirming === "demote" && (
        <ConfirmRow action="Make me a member" busyAction="Saving…" onConfirm={onDemote} onCancel={onCancel} busy={busy} danger={false}>
          {youKeepSettings
            ? "Make yourself a member? As a site admin you keep these settings."
            : `Make yourself a member? You lose access to ${leagueName} settings.`}
        </ConfirmRow>
      )}
    </Row>
  );
}

/** What Unlink asks (#343): the player's name afterwards, and that its matches stay. */
function unlinkQuestion(member: LeagueMember, you: boolean): string {
  const player = member.player!;
  const back = player.nameBeforeLink && player.nameBeforeLink !== player.name ? player.nameBeforeLink : null;
  const outcome = back ? `${player.name} goes back to the name ${back} and keeps its matches.` : `${player.name} keeps its name and its matches.`;
  return `Unlink ${you ? "your" : `${member.name}'s`} player? ${outcome}`;
}
