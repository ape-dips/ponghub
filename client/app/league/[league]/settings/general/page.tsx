import { plainLeagueTitle } from "@/lib/server/leagueTitle";
import LeagueGeneralSection from "@/components/settings/league/LeagueGeneralSection";

export const generateMetadata = plainLeagueTitle("League Settings | PongHub");

export default function Page() {
  return <LeagueGeneralSection />;
}
