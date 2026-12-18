import { NextResponse } from "next/server";
import { authEnabled } from "@/lib/server/auth";
import { applyNoStore } from "@/lib/server/http";
import { accountsAvailable } from "@/lib/server/accounts/session";
import { githubConfig } from "@/lib/server/accounts/githubConfig";

// { enabled }: whether writes need the shared code. While accounts are on (#257)
// it also lists the account sign-in methods; with them off the answer is as before.
export async function GET() {
  if (!accountsAvailable()) return applyNoStore(NextResponse.json({ enabled: authEnabled() }));
  const methods = githubConfig() ? ["password", "github"] : ["password"];
  return applyNoStore(NextResponse.json({ enabled: authEnabled(), methods }));
}
