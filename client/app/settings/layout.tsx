import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import PersonalSettingsShell from "@/components/settings/PersonalSettingsShell";
import { isFeatureEnabled } from "@/lib/featureToggles";

// Your settings (#325): /settings and a URL per section. 404 while the accounts toggle is off.
export default function SettingsLayout({ children }: { children: ReactNode }) {
  if (!isFeatureEnabled("accounts")) notFound();
  return <PersonalSettingsShell>{children}</PersonalSettingsShell>;
}
