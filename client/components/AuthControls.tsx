"use client";

import { useState } from "react";
import { useIsMounted } from "@/lib/useIsMounted";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "./auth/AuthContext";

export default function AuthControls() {
  const { status, openLogin, logout, token, isAuthEnabled } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const isMounted = useIsMounted();
  const isAuthenticated = status === "authenticated" && Boolean(token);

  const handleSignOut = async () => {
    setIsLoggingOut(true);
    try {
      logout();
      toast.success("Signed out", { className: "text-base", duration: 2000 });
    } finally {
      setIsLoggingOut(false);
    }
  };

  // Hold the button's space until auth is known, so the top bar doesn't shift.
  if (!isMounted || status === "loading") {
    return (
      <Button variant="outline" size="sm" className="invisible rounded-full">
        Sign in
      </Button>
    );
  }

  if (!isAuthEnabled) {
    return null;
  }

  return isAuthenticated ? (
    <Button
      onClick={handleSignOut}
      disabled={isLoggingOut}
      variant="outline"
      size="sm"
      className="rounded-full"
    >
      {isLoggingOut ? "Signing out…" : "Sign out"}
    </Button>
  ) : (
    // Outline, not filled: Record match is the one filled action in the top bar.
    <Button onClick={openLogin} variant="outline" size="sm" className="rounded-full">
      Sign in
    </Button>
  );
}
