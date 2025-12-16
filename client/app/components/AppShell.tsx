"use client";

import type { ReactNode } from "react";
import IdleScreensaver from "./IdleScreensaver";
import SiteHeader from "./SiteHeader";
import { AuthProvider } from "./auth/AuthContext";

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <IdleScreensaver />
      <SiteHeader />
      <main className="site-main">{children}</main>
    </AuthProvider>
  );
}
