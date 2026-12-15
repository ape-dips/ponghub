"use client";

import Link from "next/link";
import { Fragment } from "react";
import type { SeasonStatus } from "@/lib/seasonStatus";
import { useLeagueHref } from "@/components/league/useLeague";

/** Digits in the stats face, words in the body face: "10 days left". */
function WithNumbers({ text }: { text: string }) {
  return text.split(/(\d+(?::\d+)?)/).map((part, i) =>
    /^\d/.test(part) ? (
      <span key={i} className="font-stats">
        {part}
      </span>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

/** Time left in the season or, once it's over, who won it. Plain text, not a chip. */
export default function SeasonStatusLine({ status }: { status: SeasonStatus | null }) {
  const toHref = useLeagueHref();
  if (!status) return null;
  if (status.kind === "countdown") {
    return (
      <p className="text-sm text-muted-foreground">
        <WithNumbers text={status.text} />
      </p>
    );
  }
  return (
    <p className="min-w-0 text-sm break-words text-muted-foreground">
      Season <span className="font-stats">{status.seasonNumber}</span> complete
      {status.winnerName ? (
        <>
          {" · "}
          <Link
            href={toHref("/stats")}
            className="text-foreground underline-offset-4 hover:underline focus-visible:underline"
          >
            Winner: {status.winnerName}
          </Link>
        </>
      ) : null}
    </p>
  );
}
