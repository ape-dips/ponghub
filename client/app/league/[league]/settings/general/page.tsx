import type { Metadata } from "next";
import LeagueGeneralSection from "@/components/settings/league/LeagueGeneralSection";

export const metadata: Metadata = { title: "League Settings | PongHub" };

export default function Page() {
  return <LeagueGeneralSection />;
}
