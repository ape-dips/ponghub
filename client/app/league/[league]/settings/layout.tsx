import type { ReactNode } from "react";
import LeagueSettingsShell from "@/components/settings/league/LeagueSettingsShell";
import { pageLeagueWithName } from "@/lib/server/pageLeagueName";

// A league's settings (#326): /league/<id>/settings and a URL per section, for
// its admins and site admins (the shell tells anyone else). The league layout
// above already answers 404 with the accounts toggle off and for an unknown id.
export default async function LeagueSettingsLayout({ children, params }: { children: ReactNode; params: Promise<{ league: string }> }) {
  const league = await pageLeagueWithName(params);
  return <LeagueSettingsShell league={league}>{children}</LeagueSettingsShell>;
}
