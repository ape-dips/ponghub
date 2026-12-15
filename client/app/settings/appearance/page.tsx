import type { Metadata } from "next";
import AppearanceSection from "@/components/settings/AppearanceSection";

export const metadata: Metadata = { title: "Appearance | PongHub" };

export default function Page() {
  return <AppearanceSection />;
}
