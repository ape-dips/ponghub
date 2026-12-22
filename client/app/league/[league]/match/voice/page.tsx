// /match/voice for the league in the URL (#301): one implementation, see lib/server/pageLeague.ts.
import { plainLeagueTitle } from "@/lib/server/leagueTitle";
export { default } from "@/app/match/voice/page";

// The page keeps its title and is full screen, so it doesn't name its league; this makes an unknown one a 404 (#449).
export const generateMetadata = plainLeagueTitle("Record by Voice | PongHub");

export const dynamic = "force-dynamic";
