import type { Metadata } from "next";
import YourLeaguesSection from "@/components/settings/YourLeaguesSection";

export const metadata: Metadata = { title: "Your Leagues | PongHub" };

export default function Page() {
  return <YourLeaguesSection />;
}
