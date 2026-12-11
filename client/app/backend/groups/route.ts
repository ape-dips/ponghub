import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { currentUser, requireAccountsEnabled, requireSameOrigin } from "@/lib/server/accounts/session";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import { parseGroupInput } from "@/lib/server/groupRegistry";
import { GroupService } from "@/lib/server/groupService";
import { BadRequestError, ForbiddenError, UnauthorizedError } from "@/lib/server/errors";

// Creates a group: its own league with its own season 1 (#262). Site admins only;
// the creator becomes its admin. Behind the accounts toggle.
export async function POST(request: Request) {
  try {
    requireAccountsEnabled();
    const user = await currentUser(request);
    if (!user) throw new UnauthorizedError("Sign in to create a group");
    requireSameOrigin(request);
    if (!isSiteAdmin(user)) throw new ForbiddenError("Only site admins can create groups");
    const body = await request.json().catch(() => {
      throw new BadRequestError("Send the group as JSON");
    });
    const group = await new GroupService().create(user, parseGroupInput(body));
    return jsonNoStore({ group }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
