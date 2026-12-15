import type { Metadata } from "next";
import LeagueInviteSection from "@/components/settings/league/LeagueInviteSection";

export const metadata: Metadata = { title: "Invite Code | PongHub" };

export default function Page() {
  return <LeagueInviteSection />;
}
