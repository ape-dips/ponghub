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

  if (!isMounted || status === "loading") {
    return <span className="text-sm text-muted-foreground">Loading...</span>;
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
    >
      {isLoggingOut ? "Signing out..." : "Sign out"}
    </Button>
  ) : (
    <Button onClick={openLogin} size="sm">
      Sign in
    </Button>
  );
}
