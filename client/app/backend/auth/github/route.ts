import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { SelfService, requireAccount } from "@/lib/server/accounts/selfService";
import { GroupService } from "@/lib/server/groupService";

// Disconnects GitHub from your account (#324, #359): 409 when it's the only way
// to sign in, 404 when none is connected. Better Auth's unlinkAccount removes it.
// Works whether or not GitHub sign-in is configured. Behind the accounts toggle.
export async function DELETE(request: Request) {
  try {
    const user = await requireAccount(request);
    await new SelfService().disconnectGitHub(request, user);
    return jsonNoStore({ user: await new GroupService().sessionUser(user) });
  } catch (error) {
    return handleApiError(error);
  }
}
