"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { MATCH_HISTORY_PAGE_SIZE } from "@/lib/config";
import { formatDateTime, formatTime } from "@/lib/dates";
import type { Match, Player } from "@/lib/types";
import { cn } from "@/lib/utils";
import MatchEditForm from "./MatchEditForm";
import { groupByDay } from "./groupByDay";
import MatchRowMenu from "./MatchRowMenu";
import type { MatchDraft } from "./types";

type MatchHistoryListProps = {
  matches: Match[];
  /** The server's time, for "Today" and "Yesterday" (no Date.now() during render). */
  now: number;
  playerIndex: Map<number, Player>;
  sortedPlayers: Player[];
  editingMatchId: number | null;
  savingMatchId: number | null;
  deletingMatchId: number | null;
  draft: MatchDraft | null;
  onStartEditing: (match: Match) => void;
  onCancelEditing: () => void;
  onSave: (event: FormEvent<HTMLFormElement>, match: Match) => void;
  onDelete: (match: Match) => void;
  onUpdateDraftPlayer: (slot: "playerOneId" | "playerTwoId", value: number | "") => void;
  onUpdateDraftScore: (key: "playerOneScore" | "playerTwoScore", value: string) => void;
  onSelectWinner: (winnerId: number) => void;
};

/** A name in a row: the winner is <strong>, long names truncate with the full name in title. */
function RowName({ name, isWinner, align }: { name: string; isWinner: boolean; align: "left" | "right" }) {
  const Tag = isWinner ? "strong" : "span";
  return (
    <Tag
      title={name}
      className={cn(
        "min-w-0 truncate",
        align === "right" ? "text-right" : "text-left",
        isWinner ? "font-semibold text-foreground" : "font-normal text-muted-foreground",
      )}
    >
      {name}
    </Tag>
  );
}

/**
 * The match feed: one row per match, "Christian 11-4 Aksel" with the winner in bold
 * and the scores lined up in one column, the date muted, and the row actions
 * in one overflow menu. Shows the newest page of matches first, then more on request;
 * the parent keys it on the filters, so a new filter starts from the first page again.
 */
export default function MatchHistoryList({
  matches,
  now,
  playerIndex,
  sortedPlayers,
  editingMatchId,
  savingMatchId,
  deletingMatchId,
  draft,
  onStartEditing,
  onCancelEditing,
  onSave,
  onDelete,
  onUpdateDraftPlayer,
  onUpdateDraftScore,
  onSelectWinner,
}: MatchHistoryListProps) {
  const [shownCount, setShownCount] = useState(MATCH_HISTORY_PAGE_SIZE);
  const shown = matches.slice(0, shownCount);
  return (
    <>
      {groupByDay(shown, now).map((group) => (
        <div key={group.key}>
          <h2 className="top-[calc(var(--header-height)+1px+env(safe-area-inset-top))] z-10 -mx-4 bg-background px-4 py-2 text-sm font-medium text-muted-foreground max-lg:sticky sm:mx-0 sm:px-0 lg:pt-0">
            {group.heading}
          </h2>
          <ul
            aria-label={`Matches, ${group.heading}`}
            className="-mx-4 divide-y divide-border border-y border-border sm:mx-0 md:rounded-xl md:border md:bg-card"
          >
            {group.matches.map((match) => {
              const playerOneName = playerIndex.get(match.playerIds[0])?.name ?? "Unknown";
              const playerTwoName = playerIndex.get(match.playerIds[1])?.name ?? "Unknown";
              const listKey = `${match.id}-${match.recordedAt}`;

              if (editingMatchId === match.id && draft) {
                return (
                  <li key={listKey} className="bg-muted/30 px-4">
                    <MatchEditForm
                      match={match}
                      draft={draft}
                      playerIndex={playerIndex}
                      sortedPlayers={sortedPlayers}
                      isSaving={savingMatchId === match.id}
                      onSave={onSave}
                      onCancel={onCancelEditing}
                      onUpdatePlayer={onUpdateDraftPlayer}
                      onUpdateScore={onUpdateDraftScore}
                      onSelectWinner={onSelectWinner}
                    />
                  </li>
                );
              }

              return (
                <li key={listKey} className="flex min-h-14 items-center gap-1 py-2 pl-4 pr-2 sm:gap-4 lg:min-h-12 lg:py-1.5 max-lg:[&_*]:scroll-mt-10">
                  <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                    <p className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-x-3 text-base sm:flex-1">
                      <RowName name={playerOneName} isWinner={match.winnerId === match.playerIds[0]} align="right" />{" "}
                      <span className="font-stats text-foreground">
                        {match.scores[0]}-{match.scores[1]}
                      </span>{" "}
                      <RowName name={playerTwoName} isWinner={match.winnerId === match.playerIds[1]} align="left" />
                    </p>{" "}
                    <p className="mt-0.5 text-center text-sm text-muted-foreground tabular-nums sm:mt-0 sm:w-16 sm:shrink-0 sm:text-right">
                      <time dateTime={match.recordedAt} title={formatDateTime(match.recordedAt)}>
                        {formatTime(match.recordedAt)}
                      </time>
                    </p>
                  </div>
                  <MatchRowMenu
                    match={match}
                    playerOneName={playerOneName}
                    playerTwoName={playerTwoName}
                    editDisabled={editingMatchId !== null}
                    isDeleting={deletingMatchId === match.id}
                    onEdit={() => onStartEditing(match)}
                    onDelete={() => onDelete(match)}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {matches.length > shown.length ? (
        <div className="flex flex-col items-center gap-2">
          <p className="text-sm text-muted-foreground tabular-nums">
            Showing {shown.length} of {matches.length} matches
          </p>
          <Button
            variant="outline"
            className="h-12 lg:h-11"
            onClick={() => setShownCount((count) => count + MATCH_HISTORY_PAGE_SIZE)}
          >
            Show more
          </Button>
        </div>
      ) : null}
    </>
  );
}
