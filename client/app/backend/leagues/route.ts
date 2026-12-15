import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { currentUser, requireAccountsEnabled, requireSameOrigin } from "@/lib/server/accounts/session";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import { SiteAdminService, requireSiteAdmin } from "@/lib/server/accounts/siteAdminService";
import { parseLeagueInput } from "@/lib/server/groupRegistry";
import { GroupService } from "@/lib/server/groupService";
import { BadRequestError, ForbiddenError, UnauthorizedError } from "@/lib/server/errors";

// Every league with its member count, for Site > Leagues (#325). Site admins only.
export async function GET(request: Request) {
  try {
    await requireSiteAdmin(request);
    return jsonNoStore({ leagues: await new SiteAdminService().leagues() });
  } catch (error) {
    return handleApiError(error);
  }
}

// Creates a league with its own season 1 (#262, #323): `{ name }`, unique
// ignoring case. Site admins only; the creator becomes its admin. Behind the
// accounts toggle.
export async function POST(request: Request) {
  try {
    requireAccountsEnabled();
    const user = await currentUser(request);
    if (!user) throw new UnauthorizedError("Sign in to create a league");
    requireSameOrigin(request);
    if (!(await isSiteAdmin(user))) throw new ForbiddenError("Only site admins can create leagues");
    const body = await request.json().catch(() => {
      throw new BadRequestError("Send the league as JSON");
    });
    const league = await new GroupService().create(user, parseLeagueInput(body));
    return jsonNoStore({ league }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
