import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { groupAdminRequest, groupRequest } from "@/lib/server/groupAdmin";
import { MemberService, parseRole } from "@/lib/server/accounts/members";
import { BadRequestError, ForbiddenError } from "@/lib/server/errors";

// One member of a group (#264). PUT changes their role, DELETE removes them:
// group admins and site admins, or members removing themselves. A group always
// keeps an admin (409). Behind the accounts toggle.

type Context = { params: Promise<{ slug: string; userId: string }> };

export async function PUT(request: Request, { params }: Context) {
  try {
    const { slug, userId } = await params;
    const { group } = await groupAdminRequest(request, slug);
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
    const { slug, userId } = await params;
    const { user, group, isAdmin } = await groupRequest(request, slug);
    if (!isAdmin && user.id !== userId) throw new ForbiddenError("Only the group's admins can do that");
    await new MemberService().remove(group.id, userId);
    return jsonNoStore({ removed: userId });
  } catch (error) {
    return handleApiError(error);
  }
}
