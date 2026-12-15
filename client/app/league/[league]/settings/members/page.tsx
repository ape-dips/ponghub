import type { Metadata } from "next";
import LeagueMembersSection from "@/components/settings/league/LeagueMembersSection";

export const metadata: Metadata = { title: "League Members | PongHub" };

export default function Page() {
  return <LeagueMembersSection />;
}
