import { NextResponse } from "next/server";
import { applyNoStore, handleApiError, jsonNoStore } from "@/lib/server/http";
import { groupAdminRequest, groupRequest } from "@/lib/server/groupAdmin";
import { GroupService } from "@/lib/server/groupService";
import { parseLeagueInput } from "@/lib/server/groupRegistry";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import { BadRequestError, ForbiddenError } from "@/lib/server/errors";

// A league itself (#326), by id. PATCH {name} renames it: its admins and site
// admins, a name no other league has. DELETE {confirm} deletes it with its data
// and memberships once `confirm` is its name: site admins only, never the
// legacy league (409). Behind the accounts toggle.

type Context = { params: Promise<{ league: string }> };

const readJson = (request: Request) =>
  request.json().catch(() => {
    throw new BadRequestError("Send the change as JSON");
  });

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { group } = await groupAdminRequest(request, (await params).league);
    const league = await new GroupService().rename(group.id, parseLeagueInput(await readJson(request)));
    return jsonNoStore({ league });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { user, group } = await groupRequest(request, (await params).league);
    if (!(await isSiteAdmin(user))) throw new ForbiddenError("Only site admins can delete a league");
    const { confirm } = ((await readJson(request)) ?? {}) as Record<string, unknown>;
    await new GroupService().delete(group.id, confirm);
    return applyNoStore(new NextResponse(null, { status: 204 }));
  } catch (error) {
    return handleApiError(error);
  }
}
