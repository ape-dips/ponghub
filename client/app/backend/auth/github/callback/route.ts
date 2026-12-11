import { NextResponse } from "next/server";
import { applyNoStore, handleApiError } from "@/lib/server/http";
import { readOAuthState } from "@/lib/server/accounts/tokens";
import { fetchGitHubProfile, requireGitHub, sameState, type GitHubConfig } from "@/lib/server/accounts/github";
import { GitHubAccounts } from "@/lib/server/accounts/githubAccounts";
import { currentUser, readCookie, setCookie, setSessionCookie } from "@/lib/server/accounts/session";
import { BadRequestError, HttpError, UnauthorizedError } from "@/lib/server/errors";

// GitHub sends the browser back here (#268). This is a top-level GET navigation
// from github.com, so it can't require a same-site Origin like the account
// POSTs do. The state, which must match the signed cookie only start sets, and
// the PKCE verifier, which only that cookie holds, protect it instead: another
// site can't make a browser finish a sign-in it didn't start. The state cookie
// is cleared whatever happens, so a callback URL can't be replayed.
export async function GET(request: Request) {
  let config: GitHubConfig;
  try {
    config = requireGitHub();
  } catch (error) {
    return handleApiError(error);
  }
  let response: NextResponse;
  try {
    response = await finish(request, config);
  } catch (error) {
    response = handleApiError(error);
  }
  return setCookie(request, response, "github", "", 0);
}

class GitHubFailedError extends HttpError {
  constructor() {
    super(502, "GitHub sign-in didn't work. Try again.");
  }
}

async function finish(request: Request, config: GitHubConfig): Promise<NextResponse> {
  const params = new URL(request.url).searchParams;
  const cookie = readCookie(request, "github");
  const saved = cookie ? readOAuthState(cookie) : null;
  const state = params.get("state");
  if (!saved || !state || !sameState(state, saved.state)) {
    throw new BadRequestError("This GitHub sign-in expired or wasn't started here. Start again.");
  }
  const error = params.get("error");
  if (error === "access_denied") throw new BadRequestError("GitHub sign-in was cancelled");
  if (error) throw new GitHubFailedError();
  const code = params.get("code");
  if (!code) throw new BadRequestError("GitHub sent no code. Start again.");

  const profile = await fetchGitHubProfile(config, request, code, saved.verifier);
  if (!profile) throw new GitHubFailedError();

  const accounts = new GitHubAccounts();
  const back = applyNoStore(NextResponse.redirect(new URL(saved.returnTo, request.url), 302));
  if (saved.linkUserId) {
    // The session must still be the one that started linking.
    const user = await currentUser(request);
    if (!user || user.id !== saved.linkUserId) throw new UnauthorizedError("Sign in to link a GitHub account");
    await accounts.link(user.id, profile);
    return back;
  }
  return setSessionCookie(request, back, await accounts.signIn(profile));
}
