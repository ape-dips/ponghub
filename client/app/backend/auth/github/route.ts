import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { UserService } from "@/lib/server/accounts/users";
import { requireAccount } from "@/lib/server/accounts/selfService";
import { GroupService } from "@/lib/server/groupService";

// Disconnects GitHub from your account (#324): 409 when it's the only way to
// sign in (no password), 404 when none is connected. Works whether or not
// GitHub sign-in is configured. Behind the accounts toggle.
export async function DELETE(request: Request) {
  try {
    const user = await requireAccount(request);
    const updated = await new UserService().disconnectGitHub(user.id);
    return jsonNoStore({ user: await new GroupService().sessionUser(updated) });
  } catch (error) {
    return handleApiError(error);
  }
}
