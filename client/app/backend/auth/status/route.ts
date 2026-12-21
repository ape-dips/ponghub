import { NextResponse } from "next/server";
import { authEnabled } from "@/lib/server/auth";
import { applyNoStore } from "@/lib/server/http";
import { accountsAvailable } from "@/lib/server/accounts/session";
import { offeredProviders } from "@/lib/server/accounts/socialProviders";

// { enabled }: whether writes need the shared code. While accounts are on (#257)
// it also lists the account sign-in methods: password, then each social sign-in
// that's set up, in the dialog's order (#359, #360). With them off the answer is as before.
export async function GET() {
  if (!accountsAvailable()) return applyNoStore(NextResponse.json({ enabled: authEnabled() }));
  return applyNoStore(NextResponse.json({ enabled: authEnabled(), methods: ["password", ...offeredProviders()] }));
}
