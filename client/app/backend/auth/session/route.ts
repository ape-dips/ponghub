import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { currentUser, requireAccountsEnabled } from "@/lib/server/accounts/session";
import { GroupService } from "@/lib/server/groupService";

// Who is signed in, from the session cookie: { user } or { user: null } (#261),
// with whether they're a site admin and their leagues and roles (#262).
// Behind the accounts toggle.
export async function GET(request: Request) {
  try {
    requireAccountsEnabled();
    const user = await currentUser(request);
    return jsonNoStore({ user: user ? await new GroupService().sessionUser(user) : null });
  } catch (error) {
    return handleApiError(error);
  }
}
