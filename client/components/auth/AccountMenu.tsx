"use client";

import { useState, type ComponentProps } from "react";
import Link from "next/link";
import { KeyRound, LogIn, LogOut, MonitorSmartphone, Settings, UserRound, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useIsMounted } from "@/lib/useIsMounted";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "./AuthContext";
import { useAccount } from "./AccountContext";
import { accountControlRef, focusAccountControlWhenItAppears } from "./focusReturn";
import { ACCOUNT_ACTION_LABELS, accountActions, accountLabel, isSignedIn, type AccountAction, type AccountMenuState } from "./accountActions";

const ICONS: Record<AccountAction, LucideIcon> = {
  signInEmail: LogIn,
  enterCode: KeyRound,
  signOut: LogOut,
  signOutEverywhere: MonitorSmartphone,
};

// Outline, not filled: Record match is the one filled action in the top bar.
const pill = "rounded-full";
const sheetItem =
  "flex min-h-14 w-full items-center gap-4 rounded-xl px-3 text-left text-base font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";

function useRunAction() {
  const { openLogin } = useAuth();
  const { openAccountSignIn, signOut } = useAccount();
  return (action: AccountAction) => {
    if (action === "signInEmail") return openAccountSignIn();
    if (action === "enterCode") return openLogin();
    // Signing out swaps this menu for the Sign in button: focus moves to it, not to <body> (#298).
    focusAccountControlWhenItAppears();
    void signOut({ everywhere: action === "signOutEverywhere" }).catch((error: unknown) => {
      focusAccountControlWhenItAppears(false);
      toast.error("Could not sign out", {
        description: error instanceof Error ? error.message : "Unexpected error",
        className: "text-base",
      });
    });
  };
}

/** Who is signed in: the account's name and email, or the access code alone. */
function Identity({ state, className }: { state: AccountMenuState; className: string }) {
  if (!state.user) return <p className={`${className} text-sm text-muted-foreground`}>Signed in with the access code</p>;
  return (
    <div className={className}>
      <p className="truncate text-sm font-semibold text-foreground" title={state.user.name}>
        {state.user.name}
      </p>
      {state.user.email && (
        <p className="truncate text-sm text-muted-foreground" title={state.user.email}>
          {state.user.email}
        </p>
      )}
    </div>
  );
}

function Trigger({ label, ...props }: { label: string } & ComponentProps<typeof Button>) {
  return (
    // Below `sm` a round icon: the header's room goes to the league switcher's name, the scope (#339). The menu shows who you are.
    <Button
      variant="outline"
      size="sm"
      className={`${pill} max-w-[min(11rem,100%)] shrink-0 pl-2.5 max-sm:size-11 max-sm:px-0`}
      title={label}
      {...props}
    >
      <UserRound className="size-4 shrink-0" aria-hidden="true" />
      <span className="truncate max-sm:sr-only">{label}</span>
    </Button>
  );
}

/** From `lg`: a dropdown under the header button, like the top nav's More. */
function DesktopMenu({ state }: { state: AccountMenuState }) {
  const run = useRunAction();
  return (
    <div className="hidden min-w-0 lg:block">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Trigger ref={accountControlRef} label={accountLabel(state)} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 p-1.5">
          <Identity state={state} className="px-2 py-1.5" />
          <DropdownMenuSeparator />
          {state.user && (
            <DropdownMenuItem asChild className="gap-3 py-2">
              <Link href="/settings/profile">
                <Settings className="size-4 text-muted-foreground" aria-hidden="true" />
                Settings
              </Link>
            </DropdownMenuItem>
          )}
          {accountActions(state).map((action) => {
            const Icon = ICONS[action];
            return (
              <DropdownMenuItem key={action} onSelect={() => run(action)} className="gap-3 py-2">
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                {ACCOUNT_ACTION_LABELS[action]}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Below `lg`: a bottom sheet, like the tab bar's More. */
function PhoneSheet({ state }: { state: AccountMenuState }) {
  const run = useRunAction();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0 lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Trigger ref={accountControlRef} label={accountLabel(state)} />
        </SheetTrigger>
        <SheetContent aria-describedby={undefined}>
          <SheetTitle className="px-4 pt-5 pb-2">Account</SheetTitle>
          <Identity state={state} className="min-w-0 px-5 pb-2" />
          <ul className="flex flex-col border-t border-border px-2 pt-2 pb-4">
            {state.user && (
              <li>
                <Link href="/settings" onClick={() => setOpen(false)} className={sheetItem}>
                  <Settings className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  Settings
                </Link>
              </li>
            )}
            {accountActions(state).map((action) => {
              const Icon = ICONS[action];
              return (
                <li key={action}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      run(action);
                    }}
                    className={sheetItem}
                  >
                    <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    {ACCOUNT_ACTION_LABELS[action]}
                  </button>
                </li>
              );
            })}
          </ul>
        </SheetContent>
      </Sheet>
    </div>
  );
}

/**
 * The header's sign-in control with the `accounts` toggle on (#267). Signed
 * out: Sign in, opening the dialog on the account tab. Signed in (an account,
 * the access code, or both): a menu with the name, what's missing, and Sign out.
 */
export default function AccountMenu() {
  const { status, token, isAuthEnabled } = useAuth();
  const account = useAccount();
  const isMounted = useIsMounted();

  // Hold the button's space until both sessions are known, so the top bar doesn't shift.
  if (!isMounted || status === "loading" || account.status === "loading") {
    return (
      <Button variant="outline" size="sm" className={`invisible ${pill}`}>
        Sign in
      </Button>
    );
  }

  const state: AccountMenuState = {
    user: account.user,
    hasCode: isAuthEnabled && status === "authenticated" && Boolean(token),
    codeRequired: isAuthEnabled,
  };

  if (!isSignedIn(state)) {
    return (
      <Button ref={accountControlRef} onClick={account.openAccountSignIn} variant="outline" size="sm" className={pill}>
        Sign in
      </Button>
    );
  }

  return (
    <>
      <DesktopMenu state={state} />
      <PhoneSheet state={state} />
    </>
  );
}
