import { plainLeagueTitle } from "@/lib/server/leagueTitle";
import LeagueGeneralSection from "@/components/settings/league/LeagueGeneralSection";

export const generateMetadata = plainLeagueTitle("League Settings | PongHub");

// Below `lg` the frame shows the list of sections here; from `lg`, beside the side menu, General.
export default function LeagueSettingsPage() {
  return <LeagueGeneralSection />;
}
