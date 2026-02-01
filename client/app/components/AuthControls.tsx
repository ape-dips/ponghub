"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "./auth/AuthContext";

export default function AuthControls() {
  const { status, openLogin, logout, token, isAuthEnabled } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const isAuthenticated = status === "authenticated" && Boolean(token);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const handleSignOut = async () => {
    setIsLoggingOut(true);
    try {
      logout();
      toast.success("Signed out", { className: "text-base", duration: 2000 });
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (!isMounted || status === "loading") {
    return <span className="text-sm text-zinc-500">Loading...</span>;
  }

  if (!isAuthEnabled) {
    return null;
  }

  return isAuthenticated ? (
    <button
      type="button"
      onClick={handleSignOut}
      className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-600 transition hover:border-zinc-500 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-60"
      disabled={isLoggingOut}
    >
      {isLoggingOut ? "Signing out..." : "Sign out"}
    </button>
  ) : (
    <button
      type="button"
      onClick={openLogin}
      className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-700"
    >
      Sign in
    </button>
  );
}
