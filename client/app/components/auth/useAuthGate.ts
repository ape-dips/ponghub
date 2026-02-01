"use client";

import { toast } from "sonner";
import { AUTH_HEADER_NAME, useAuth } from "./AuthContext";

const DEFAULT_PROMPT = "Sign in to continue";

export type AuthGate = {
  token: string | null;
  isAuthEnabled: boolean;
  ensureAuthenticated: (message?: string) => boolean;
  authHeaders: Record<string, string>;
  handleUnauthorized: (message?: string) => never;
};

export function useAuthGate(defaultMessage?: string): AuthGate {
  const { token, openLogin, logout, isAuthEnabled } = useAuth();

  const ensureAuthenticated = (message?: string): boolean => {
    if (!isAuthEnabled) {
      return true;
    }
    if (!token) {
      toast.info(message ?? defaultMessage ?? DEFAULT_PROMPT, {
        className: "text-base",
        duration: 2500,
      });
      openLogin();
      return false;
    }
    return true;
  };

  const authHeaders: Record<string, string> =
    isAuthEnabled && token ? { [AUTH_HEADER_NAME]: token } : {};

  const handleUnauthorized = (message?: string): never => {
    logout({ promptLogin: true });
    throw new Error(message ?? defaultMessage ?? DEFAULT_PROMPT);
  };

  return { token, isAuthEnabled, ensureAuthenticated, authHeaders, handleUnauthorized };
}
