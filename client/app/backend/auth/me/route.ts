import { NextResponse } from "next/server";
import { applyNoStore, handleApiError, jsonNoStore } from "@/lib/server/http";
import { UserService, parseName } from "@/lib/server/accounts/users";
import { SelfService, requireAccount } from "@/lib/server/accounts/selfService";
import { clearSessionCookie } from "@/lib/server/accounts/session";
import { GroupService } from "@/lib/server/groupService";
import { BadRequestError } from "@/lib/server/errors";

// Your own account (#324). GET shows what the settings pages need beyond the
// session (#325): how you sign in and where you're the only admin. PATCH {name} renames it; DELETE {confirm} deletes it
// once `confirm` is its name, unless it's the only admin of a league or the
// last site admin (409), and ends the session. Behind the accounts toggle.

const readJson = (request: Request) =>
  request.json().catch(() => {
    throw new BadRequestError("Send the change as JSON");
  });

export async function GET(request: Request) {
  try {
    const user = await requireAccount(request);
    const overview = await new SelfService().overview(user);
    return jsonNoStore({ user: await new GroupService().sessionUser(user), ...overview });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAccount(request);
    const { name } = ((await readJson(request)) ?? {}) as Record<string, unknown>;
    const renamed = await new UserService().rename(user.id, parseName(name));
    return jsonNoStore({ user: await new GroupService().sessionUser(renamed) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAccount(request);
    const { confirm } = ((await readJson(request)) ?? {}) as Record<string, unknown>;
    await new SelfService().delete(user.id, confirm);
    return clearSessionCookie(request, applyNoStore(new NextResponse(null, { status: 204 })));
  } catch (error) {
    return handleApiError(error);
  }
}
