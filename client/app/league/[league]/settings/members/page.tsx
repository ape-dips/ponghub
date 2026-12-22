import { plainLeagueTitle } from "@/lib/server/leagueTitle";
import LeagueMembersSection from "@/components/settings/league/LeagueMembersSection";

export const generateMetadata = plainLeagueTitle("League Members | PongHub");

export default function Page() {
  return <LeagueMembersSection />;
}
