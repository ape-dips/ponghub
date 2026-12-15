import type { Metadata } from "next";
import ProfileSection from "@/components/settings/ProfileSection";

export const metadata: Metadata = { title: "Profile | PongHub" };

export default function Page() {
  return <ProfileSection />;
}
