import { NextResponse } from "next/server";
import { applyNoStore, handleApiError } from "@/lib/server/http";
import { STATE_COOKIE_TTL_SECONDS, issueOAuthState } from "@/lib/server/accounts/tokens";
import { authorizeUrl, newAuthorization, requireGitHub, safeReturnTo } from "@/lib/server/accounts/github";
import { currentUser, setCookie } from "@/lib/server/accounts/session";
import { UnauthorizedError } from "@/lib/server/errors";

// Starts connecting GitHub to the signed-in account (#268, Settings' Connect):
// ?returnTo=/path for where to land afterwards. Keeps state, the PKCE verifier,
// returnTo and the account in a signed 10-minute cookie, then sends the browser
// to GitHub. 404 unless accounts are on and GitHub is configured, 401 without a
// session. Signing in with GitHub comes back with Better Auth (#359).
export async function GET(request: Request) {
  try {
    const config = requireGitHub();
    const params = new URL(request.url).searchParams;
    const user = await currentUser(request);
    if (!user) throw new UnauthorizedError("Sign in to link a GitHub account");

    const { state, verifier, challenge } = newAuthorization();
    const cookie = issueOAuthState({ state, verifier, returnTo: safeReturnTo(params.get("returnTo")), linkUserId: user.id });
    const response = applyNoStore(NextResponse.redirect(authorizeUrl(config, request, state, challenge), 302));
    return setCookie(request, response, "github", cookie, STATE_COOKIE_TTL_SECONDS);
  } catch (error) {
    return handleApiError(error);
  }
}
