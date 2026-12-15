"use client";

import { useEffect, useRef, type ReactNode } from "react";
import PageWrapper from "@/components/PageWrapper";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/components/auth/AccountContext";
import { SettingsFrame } from "./SettingsFrame";
import { SETTINGS_HOME, personalSettingsGroups } from "./sections";

/**
 * Your settings (#325), at /settings. Signed out, the page asks you to sign in
 * and opens the sign-in dialog once; signing out from here (Sign out
 * everywhere) only shows the prompt. Site admins also get the Site group.
 */
export default function PersonalSettingsShell({ children }: { children: ReactNode }) {
  const { status, user, openAccountSignIn } = useAccount();
  const asked = useRef(false);

  useEffect(() => {
    if (status !== "ready" || asked.current) return;
    asked.current = true;
    if (!user) openAccountSignIn();
  }, [status, user, openAccountSignIn]);

  if (!user) {
    return (
      <PageWrapper title="Settings">
        {status === "loading" ? (
          <p className="text-muted-foreground">Loading…</p>
        ) : (
          <div className="flex flex-col items-start gap-4">
            <p className="text-muted-foreground">Sign in to see your settings.</p>
            <Button onClick={openAccountSignIn}>Sign in</Button>
          </div>
        )}
      </PageWrapper>
    );
  }

  return (
    <SettingsFrame title="Settings" home={SETTINGS_HOME} groups={personalSettingsGroups(user.siteAdmin)}>
      {children}
    </SettingsFrame>
  );
}

/** A Site section's content, for site admins only: anyone else who opens its URL is told so. */
export function SiteAdminsOnly({ children }: { children: ReactNode }) {
  const { user } = useAccount();
  if (!user?.siteAdmin) return <p className="text-muted-foreground">Only site admins can see this page.</p>;
  return children;
}
