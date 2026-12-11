"use client";

import type { ReactNode } from "react";
import { AuthProvider } from "./AuthContext";
import { AccountProvider } from "./AccountContext";
import AuthDialog from "./AuthDialog";

/**
 * Everything sign-in: the access-code session (AuthProvider), the account
 * session behind the `accounts` toggle (AccountProvider, #267) and the
 * sign-in dialog they share.
 */
export default function AuthLayer({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <AccountProvider>
        {children}
        <AuthDialog />
      </AccountProvider>
    </AuthProvider>
  );
}
