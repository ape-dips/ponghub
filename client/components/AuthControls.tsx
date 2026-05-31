"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
