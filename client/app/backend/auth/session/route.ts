import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { publicUser } from "@/lib/server/accounts/users";
import { currentUser, requireAccountsEnabled } from "@/lib/server/accounts/session";

// Who is signed in, from the session cookie: { user } or { user: null } (#261).
// Behind the accounts toggle.
export async function GET(request: Request) {
  try {
    requireAccountsEnabled();
    const user = await currentUser(request);
    return jsonNoStore({ user: user ? publicUser(user) : null });
  } catch (error) {
    return handleApiError(error);
  }
}
