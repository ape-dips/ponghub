import type { Metadata } from "next";
import LeagueGeneralSection from "@/components/settings/league/LeagueGeneralSection";

export const metadata: Metadata = { title: "League Settings | PongHub" };

// Below `lg` the frame shows the list of sections here; from `lg`, beside the side menu, General.
export default function LeagueSettingsPage() {
  return <LeagueGeneralSection />;
}
