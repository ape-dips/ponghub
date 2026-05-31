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
      <main className="min-h-[calc(100vh-4rem)]">{children}</main>
    </AuthProvider>
  );
}
