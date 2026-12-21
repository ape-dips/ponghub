"use client";

import { createContext, useContext } from "react";
import type { TournamentGroup } from "@/lib/types";
import { roundName, roundShortName } from "./bracket";

/**
 * The words the shared tournament components show. The site is in English;
 * the TV display (display/TournamentDisplay.tsx) is in Norwegian, because it
 * hangs on an office wall in Norway. Wording chosen by the owner.
 */
export type TournamentCopy = {
  lang: string;
  roundName: (index: number, total: number) => string;
  roundShortName: (index: number, total: number) => string;
  /** The match between the semifinal losers: [name, short name]. */
  thirdPlace: [string, string];
  groupName: (group: TournamentGroup) => string;
  bye: string;
  champion: string;
  table: { caption: (group: string) => string; rank: string; player: string; played: [string, string]; won: [string, string]; lost: [string, string]; games: [string, string]; points: [string, string]; advancing: string };
};

export const EN: TournamentCopy = {
  lang: "en",
  roundName,
  roundShortName,
  thirdPlace: ["Third place", "3rd"],
  groupName: (group) => group.name,
  bye: "Bye",
  champion: "Champion",
  table: {
    caption: (group) => `${group} table`,
    rank: "Rank",
    player: "Player",
    played: ["P", "Played"],
    won: ["W", "Won"],
    lost: ["L", "Lost"],
    games: ["G±", "Game difference"],
    points: ["P±", "Point difference"],
    advancing: "In a qualifying place",
  },
};

/** Round names counted from the final: finale, semifinale, kvartfinale, then runde 1, 2, … */
const fromEnd = (index: number, total: number) => total - 1 - index;

export const NB: TournamentCopy = {
  lang: "nb",
  roundName: (index, total) => ["Finale", "Semifinale", "Kvartfinale"][fromEnd(index, total)] ?? `Runde ${index + 1}`,
  roundShortName: (index, total) => ["Finale", "SF", "KF"][fromEnd(index, total)] ?? `R${index + 1}`,
  thirdPlace: ["Bronsefinale", "Bronse"],
  groupName: (group) => `Gruppe ${group.id}`,
  bye: "Står over",
  champion: "Vinner",
  table: {
    caption: (group) => `Tabell, ${group.toLowerCase()}`,
    rank: "Plass",
    player: "Spiller",
    played: ["K", "Kamper"],
    won: ["V", "Vunnet"],
    lost: ["T", "Tapt"],
    games: ["S±", "Settforskjell"],
    points: ["P±", "Poengforskjell"],
    advancing: "På kvalifiseringsplass",
  },
};

const CopyContext = createContext<TournamentCopy>(EN);
export const TournamentCopyProvider = CopyContext.Provider;
export const useTournamentCopy = () => useContext(CopyContext);
