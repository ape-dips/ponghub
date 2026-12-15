import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { groupAdminRequest } from "@/lib/server/groupAdmin";
import { MemberService } from "@/lib/server/accounts/members";
import { parsePlayerId } from "@/lib/server/accounts/playerLinks";
import { BadRequestError } from "@/lib/server/errors";

// Links a member to one of the league's players (#332), {playerId}: league
// admins and site admins. The player takes the account's name. The player made
// when they joined is removed, or the link refused (409) if it has matches; a
// player linked to someone else is 409 too. Behind the accounts toggle.

type Context = { params: Promise<{ league: string; userId: string }> };

export async function PUT(request: Request, { params }: Context) {
  try {
    const { league, userId } = await params;
    const { group } = await groupAdminRequest(request, league);
    const body = await request.json().catch(() => {
      throw new BadRequestError("Send the player as JSON");
    });
    const member = await new MemberService().linkPlayer(group.id, userId, parsePlayerId(body));
    return jsonNoStore({ member });
  } catch (error) {
    return handleApiError(error);
  }
}
