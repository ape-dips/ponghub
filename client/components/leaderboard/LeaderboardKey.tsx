import { ArrowDown, ArrowUp } from "lucide-react";
import { SOURCE_URL } from "@/components/shell/SiteFooter";

/** The rating rules in plain language (docs/how-it-works.md). */
export const HOW_RATINGS_WORK_URL = `${SOURCE_URL}/blob/main/docs/how-it-works.md#elo-ratings`;

/**
 * A quiet line under the table: on phones, what the arrows under each ELO
 * mean (wider screens have the "7 days" column), and where the rules are.
 */
export default function LeaderboardKey() {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <span className="inline-flex items-center gap-1 md:hidden">
        <ArrowUp className="size-3" aria-hidden="true" />
        <ArrowDown className="size-3" aria-hidden="true" />
        ELO change in the last 7 days
      </span>
      <a
        href={HOW_RATINGS_WORK_URL}
        className="inline-flex min-h-11 items-center underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:min-h-6"
      >
        How ratings work
      </a>
    </p>
  );
}
