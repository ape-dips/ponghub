import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { UserService, parseSignUp } from "@/lib/server/accounts/users";
import { requireAccountsEnabled, requireSameOrigin, setSessionCookie } from "@/lib/server/accounts/session";
import { SignUpLimit } from "@/lib/server/accounts/limits";
import { GroupService } from "@/lib/server/groupService";
import { PlayerLinkService } from "@/lib/server/accounts/playerLinks";
import { clientIp } from "@/lib/server/services/loginAttempts";
import { BadRequestError, TooManyRequestsError } from "@/lib/server/errors";

// Creates an email account and signs the browser in (#261). An invite code, if
// given, joins that league as a member; a wrong one creates nothing (#262).
// Each IP gets 10 sign-ups an hour, since each costs an Argon2 hash.
// Behind the accounts toggle.
export async function POST(request: Request) {
  try {
    requireAccountsEnabled();
    requireSameOrigin(request);
    const body = await request.json().catch(() => {
      throw new BadRequestError("Send the account as JSON");
    });
    const account = parseSignUp(body);

    const ip = clientIp(request);
    const limit = new SignUpLimit();
    const waitMs = await limit.blockedFor(ip);
    if (waitMs > 0) throw new TooManyRequestsError("sign-ups from this network", waitMs);

    const { inviteCode } = body as Record<string, unknown>;
    const groups = new GroupService();
    const hasCode = typeof inviteCode === "string" ? inviteCode.trim() !== "" : inviteCode !== undefined && inviteCode !== null;
    const group = hasCode ? await groups.checkInviteCode(inviteCode, ip) : null;

    await limit.counted(ip);
    const users = new UserService();
    const created = await users.signUp(account, group ? [{ groupId: group.id, role: "member" }] : []);
    // Joining gives the new member a player in the league, named after them (#332).
    const user = (group && (await new PlayerLinkService().provide(created.id, group.id))) || created;
    return setSessionCookie(request, jsonNoStore({ user: await groups.sessionUser(user) }, { status: 201 }), user);
  } catch (error) {
    return handleApiError(error);
  }
}
