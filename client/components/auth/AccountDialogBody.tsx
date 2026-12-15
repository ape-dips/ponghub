"use client";

import { useState } from "react";
import { Tabs } from "radix-ui";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "./AuthContext";
import { useAccount, type SignInTab } from "./AccountContext";
import { ACCESS_CODE_HINT, AccessCodeForm } from "./AccessCodeForm";
import AccountForm, { type AccountFormMode } from "./AccountForm";
import { codeWorksIn } from "./writeAccess";
import { useLeagueId } from "@/components/league/useLeague";

const ACCOUNT_HINT = "Your account records matches in the leagues you have joined.";

const tab =
  "flex h-10 items-center justify-center rounded-full px-3 text-sm font-semibold text-muted-foreground transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:min-h-11 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm";

/**
 * The sign-in dialog with the `accounts` toggle on (#267): an account (sign in
 * or create one) and the shared access code, as two tabs. The code only writes
 * in the legacy league, so other leagues' pages offer the account alone. A write
 * gate in the legacy league opens the dialog on the code, anything else on the account.
 */
export default function AccountDialogBody() {
  const { isAuthEnabled } = useAuth();
  const { dialogTab, user } = useAccount();
  // No shared secret on the server: writes are open, so there is no code to enter.
  const leagueId = useLeagueId();
  const codeOffered = isAuthEnabled && codeWorksIn(leagueId);
  const [current, setCurrent] = useState<SignInTab>(codeOffered ? dialogTab : "account");
  const [mode, setMode] = useState<AccountFormMode>("signin");
  const creating = current === "account" && mode === "create" && !user;

  const account = user ? (
    <p className="mt-5 text-sm text-muted-foreground">
      Signed in as <span className="font-medium break-words text-foreground">{user.name}</span> ({user.email}).
    </p>
  ) : (
    <AccountForm mode={mode} onModeChange={setMode} />
  );

  return (
    <>
      <DialogTitle className="text-lg font-semibold text-foreground">{creating ? "Create account" : "Sign in"}</DialogTitle>
      <DialogDescription className="mt-1 text-sm text-muted-foreground">
        {current === "code" ? ACCESS_CODE_HINT : ACCOUNT_HINT}
      </DialogDescription>
      {codeOffered ? (
        <Tabs.Root value={current} onValueChange={(value) => setCurrent(value as SignInTab)} className="mt-5">
          <Tabs.List aria-label="Sign in with" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
            <Tabs.Trigger value="account" className={tab}>
              Account
            </Tabs.Trigger>
            <Tabs.Trigger value="code" className={tab}>
              Access code
            </Tabs.Trigger>
          </Tabs.List>
          {/* tabIndex -1: each panel starts with a field, so the panel itself is no tab stop (#298). */}
          <Tabs.Content value="account" tabIndex={-1} className="outline-none">
            {account}
          </Tabs.Content>
          <Tabs.Content value="code" tabIndex={-1} className="outline-none">
            <AccessCodeForm stacked />
          </Tabs.Content>
        </Tabs.Root>
      ) : (
        account
      )}
    </>
  );
}
