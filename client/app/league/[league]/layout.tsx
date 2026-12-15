import type { ReactNode } from "react";
import { pageLeague } from "@/lib/server/pageLeague";

// The pages of one league (#266, #323): /league/<id>/... Each page here re-exports
// the legacy league's page, which reads the league from `params` (lib/server/pageLeague.ts).
// 404 for every page while the accounts toggle is off, and for an unknown id.
export default async function LeagueLayout({ children, params }: { children: ReactNode; params: Promise<{ league: string }> }) {
  await pageLeague(params);
  return children;
}
