// /players/compare for the league in the URL (#266): one implementation, see lib/server/pageLeague.ts.
import { leagueTitle } from "@/lib/server/leagueTitle";
export { default } from "@/app/players/compare/page";

// The league's name goes in front of the page's, in its own `generateMetadata` (#425, #454): no loading.tsx
// above league pages, so the title still lands in the head (CLAUDE.md, Loading and error pages).
export const generateMetadata = leagueTitle("Compare Players");

export const dynamic = "force-dynamic";
