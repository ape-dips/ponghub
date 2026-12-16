import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { groupAdminRequest } from "@/lib/server/groupAdmin";
import { MemberService } from "@/lib/server/accounts/members";
import { parsePlayerId } from "@/lib/server/accounts/playerLinks";
import { BadRequestError } from "@/lib/server/errors";

// A member's player in the league (#332), for league admins and site admins,
// behind the accounts toggle. PUT {playerId} links one of the league's players:
// it takes the account's name; a player made for them (at join or by POST) is
// removed, or the link refused (409) if it has matches, and an older player is
// unlinked (#343); a player linked to someone else is 409 too. POST gives a member with no player (a league's creator) a new one
// named after the account; one who has a player is 409. DELETE unlinks the
// player (#343): it gets back the name it had before the link, keeps its
// matches, and the member has no player.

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

export async function POST(request: Request, { params }: Context) {
  try {
    const { league, userId } = await params;
    const { group } = await groupAdminRequest(request, league);
    const member = await new MemberService().createPlayer(group.id, userId);
    return jsonNoStore({ member }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { league, userId } = await params;
    const { group } = await groupAdminRequest(request, league);
    const member = await new MemberService().unlinkPlayer(group.id, userId);
    return jsonNoStore({ member });
  } catch (error) {
    return handleApiError(error);
  }
}
