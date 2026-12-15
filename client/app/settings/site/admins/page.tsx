import type { Metadata } from "next";
import SiteAdminsSection from "@/components/settings/SiteAdminsSection";

export const metadata: Metadata = { title: "Site Admins | PongHub" };

export default function Page() {
  return <SiteAdminsSection />;
}
