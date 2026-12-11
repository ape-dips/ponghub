import { NextResponse } from "next/server";
import { applyNoStore, handleApiError } from "@/lib/server/http";
import { UserService } from "@/lib/server/accounts/users";
import { clearSessionCookie, currentUser, requireAccountsEnabled, requireSameOrigin } from "@/lib/server/accounts/session";
import { UnauthorizedError } from "@/lib/server/errors";

// Signs this browser out; ?everywhere=1 signs out every session the user has (#261).
// Behind the accounts toggle.
export async function POST(request: Request) {
  try {
    requireAccountsEnabled();
    requireSameOrigin(request);
    if (new URL(request.url).searchParams.get("everywhere") === "1") {
      const users = new UserService();
      const user = await currentUser(request, users);
      if (!user) throw new UnauthorizedError("Sign in to sign out everywhere");
      await users.signOutEverywhere(user.id);
    }
    return clearSessionCookie(request, applyNoStore(new NextResponse(null, { status: 204 })));
  } catch (error) {
    return handleApiError(error);
  }
}
