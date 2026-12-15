import type { Metadata } from "next";
import ProfileSection from "@/components/settings/ProfileSection";

export const metadata: Metadata = { title: "Settings | PongHub" };

// Below `lg` the frame shows the list of sections here; from `lg`, beside the side menu, the first one.
export default function SettingsPage() {
  return <ProfileSection />;
}
