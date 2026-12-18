"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs } from "radix-ui";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "./AuthContext";
import { useAccount, type SignInTab } from "./AccountContext";
import { ACCESS_CODE_HINT, AccessCodeForm } from "./AccessCodeForm";
import AccountForm, { type AccountFormMode } from "./AccountForm";
import ForgotPasswordForm, { RESET_HINT, ResetLinkSent } from "./ForgotPasswordForm";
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
  // Forgot password (#357) in place of Sign in, and the email carried between the two.
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState("");
  const [switched, setSwitched] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const onAccount = current === "account" && !user;
  const creating = onAccount && mode === "create";
  const resetting = onAccount && forgot;

  if (sent) return <CheckEmail sent={sent} />;

  const switchTo = (toForgot: boolean) => (typed: string) => {
    setEmail(typed);
    setForgot(toForgot);
    setSwitched(true);
  };

  const account = user ? (
    <p className="mt-5 text-sm text-muted-foreground">
      Signed in as <span className="font-medium break-words text-foreground">{user.name}</span> ({user.email}).
    </p>
  ) : forgot ? (
    <div className="mt-5">
      <ForgotPasswordForm
        initialEmail={email}
        autoFocus
        onSent={(to) => setSent({ kind: "reset", email: to })}
        onBack={switchTo(false)}
      />
    </div>
  ) : (
    <AccountForm
      mode={mode}
      onModeChange={setMode}
      onCreated={(to) => setSent({ kind: "verify", email: to })}
      onForgot={switchTo(true)}
      initialEmail={email}
      focusEmail={switched}
    />
  );

  return (
    <>
      <DialogTitle className="text-lg font-semibold text-foreground">
        {creating ? "Create account" : resetting ? "Reset password" : "Sign in"}
      </DialogTitle>
      <DialogDescription className="mt-1 text-sm text-muted-foreground">
        {current === "code" ? ACCESS_CODE_HINT : resetting ? RESET_HINT : ACCOUNT_HINT}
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

/** An email is on its way: the link to verify a new account, or to choose a new password. */
type Sent = { kind: "verify" | "reset"; email: string };

/**
 * After Create account (#355): nobody is signed in until the email is verified.
 * Better Auth says the same whether the email already had an account, so this
 * does too, and points to the one way to a new link that works either way:
 * signing in sends one. After Forgot password (#357) the same, for the reset
 * link. Done takes focus, since the form that had it is gone; the dialog is
 * already open, so Done carries the message for screen readers.
 */
function CheckEmail({ sent: { kind, email } }: { sent: Sent }) {
  const { closeLogin } = useAuth();
  const verifying = kind === "verify";
  return (
    <>
      <DialogTitle className="text-lg font-semibold text-foreground">Check your email</DialogTitle>
      <DialogDescription id="check-email-sent" className="mt-1 text-sm text-muted-foreground">
        {verifying ? (
          <>
            We sent a link to <span className="font-medium break-words text-foreground">{email}</span>. Open it to verify your
            email and sign in.
          </>
        ) : (
          <ResetLinkSent email={email} />
        )}
      </DialogDescription>
      {verifying ? (
        <p id="check-email-again" className="mt-3 text-sm text-muted-foreground">
          No email? Sign in with this email and password to get a new link.
        </p>
      ) : null}
      <div className="mt-5 flex flex-col sm:flex-row sm:justify-end">
        <Button
          type="button"
          onClick={closeLogin}
          autoFocus
          aria-describedby={verifying ? "check-email-sent check-email-again" : "check-email-sent"}
        >
          Done
        </Button>
      </div>
    </>
  );
}
