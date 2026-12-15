import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { currentUser, requireAccountsEnabled, requireSameOrigin } from "@/lib/server/accounts/session";
import { GroupService } from "@/lib/server/groupService";
import { clientIp } from "@/lib/server/services/loginAttempts";
import { UnauthorizedError } from "@/lib/server/errors";

// Joins the league with this invite code as a member (#262). Already in it:
// nothing changes. Wrong codes are limited per IP and per account, and never
// say which leagues exist. Behind the accounts toggle.
export async function POST(request: Request) {
  try {
    requireAccountsEnabled();
    const user = await currentUser(request);
    if (!user) throw new UnauthorizedError("Sign in to join a league");
    requireSameOrigin(request);
    const { code } = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const groups = new GroupService();
    const group = await groups.checkInviteCode(code, clientIp(request), user.id);
    return jsonNoStore({ league: await groups.join(user, group) });
  } catch (error) {
    return handleApiError(error);
  }
}
