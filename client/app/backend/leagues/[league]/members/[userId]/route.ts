import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { groupAdminRequest, groupRequest } from "@/lib/server/groupAdmin";
import { MemberService, parseRole } from "@/lib/server/accounts/members";
import { BadRequestError, ForbiddenError } from "@/lib/server/errors";

// One member of a league (#264). PUT changes their role, DELETE removes them:
// league admins and site admins, or members removing themselves. A league always
// keeps an admin (409). Behind the accounts toggle.

type Context = { params: Promise<{ league: string; userId: string }> };

export async function PUT(request: Request, { params }: Context) {
  try {
    const { league, userId } = await params;
    const { group } = await groupAdminRequest(request, league);
    const body = await request.json().catch(() => {
      throw new BadRequestError("Send the role as JSON");
    });
    const member = await new MemberService().setRole(group.id, userId, parseRole(body));
    return jsonNoStore({ member });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { league, userId } = await params;
    const { user, group, isAdmin } = await groupRequest(request, league);
    if (!isAdmin && user.id !== userId) throw new ForbiddenError("Only the league's admins can do that");
    await new MemberService().remove(group.id, userId);
    return jsonNoStore({ removed: userId });
  } catch (error) {
    return handleApiError(error);
  }
}
