import type { VoiceProposal } from "./parseMatchUtterance";

/**
 * "Morten" when two players are called Morten: the match is still proposed,
 * and the tablet asks which one was meant. Pure, so the server (building
 * proposals) and the tablet (picking) share it.
 */

export type Side = "winner" | "loser";

/** The players a side could be. That side's id is 0 until one is picked. */
export type Choices = Partial<Record<Side, number[]>>;

const SIDES: Side[] = ["winner", "loser"];
const other = (side: Side): Side => (side === "winner" ? "loser" : "winner");
const idOf = (proposal: VoiceProposal, side: Side) => (side === "winner" ? proposal.winnerId : proposal.loserId);

function withSide(proposal: VoiceProposal, side: Side, id: number): VoiceProposal {
  const choices: Choices = { ...proposal.choices };
  delete choices[side];
  const next = { ...proposal, [side === "winner" ? "winnerId" : "loserId"]: id };
  if (choices.winner || choices.loser) return { ...next, choices };
  delete next.choices;
  return next;
}

/** Fills in a side whose choices come down to one once the other player is known ("Morten slo Morten"). */
function settle(proposal: VoiceProposal): VoiceProposal {
  let next = proposal;
  for (const side of [...SIDES, ...SIDES]) {
    const options = next.choices?.[side];
    if (!options) continue;
    const left = options.filter((id) => id !== idOf(next, other(side)));
    if (left.length === 1) next = withSide(next, side, left[0]);
    else next = { ...next, choices: { ...next.choices, [side]: left } };
  }
  return next;
}

export const needsChoice = (proposal: VoiceProposal) => Boolean(proposal.choices);

/**
 * A proposal from the players each side could be: one id is that player,
 * several mean the user picks. Null when it can only be someone against themselves.
 */
export function proposalFrom(winnerIds: number[], loserIds: number[], winnerScore: number, loserScore: number): VoiceProposal | null {
  if (!winnerIds.length || !loserIds.length) return null;
  const choices: Choices = {
    ...(winnerIds.length > 1 ? { winner: winnerIds } : {}),
    ...(loserIds.length > 1 ? { loser: loserIds } : {}),
  };
  const proposal = settle({
    winnerId: winnerIds.length === 1 ? winnerIds[0] : 0,
    loserId: loserIds.length === 1 ? loserIds[0] : 0,
    winnerScore,
    loserScore,
    ...(choices.winner || choices.loser ? { choices } : {}),
  });
  return !proposal.choices && proposal.winnerId === proposal.loserId ? null : proposal;
}

const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((id) => b.includes(id));

/**
 * The user picked a player for one side of one match. The same name said in
 * the other matches of the recording means the same person, so they get it too.
 */
export function choosePlayer(rows: VoiceProposal[], index: number, side: Side, id: number): VoiceProposal[] {
  const options = rows[index]?.choices?.[side];
  if (!options?.includes(id)) return rows;
  return rows.map((row, i) => {
    if (i === index) return settle(withSide(row, side, id));
    const same = SIDES.find((s) => row.choices?.[s] && sameSet(row.choices[s], options) && idOf(row, other(s)) !== id);
    return same ? settle(withSide(row, same, id)) : row;
  });
}
