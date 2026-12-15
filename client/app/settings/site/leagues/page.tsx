import type { Metadata } from "next";
import SiteLeaguesSection from "@/components/settings/SiteLeaguesSection";

export const metadata: Metadata = { title: "Leagues | PongHub" };

export default function Page() {
  return <SiteLeaguesSection />;
}
