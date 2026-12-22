import { plainLeagueTitle } from "@/lib/server/leagueTitle";
import LeagueInviteSection from "@/components/settings/league/LeagueInviteSection";

export const generateMetadata = plainLeagueTitle("Invite Code | PongHub");

export default function Page() {
  return <LeagueInviteSection />;
}
