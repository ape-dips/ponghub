import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { UserService, parseSignUp, publicUser } from "@/lib/server/accounts/users";
import { requireAccountsEnabled, requireSameOrigin, setSessionCookie } from "@/lib/server/accounts/session";
import { BadRequestError } from "@/lib/server/errors";

// Creates an email account and signs the browser in (#261). Behind the accounts toggle.
export async function POST(request: Request) {
  try {
    requireAccountsEnabled();
    requireSameOrigin(request);
    const body = await request.json().catch(() => {
      throw new BadRequestError("Send the account as JSON");
    });
    const user = await new UserService().signUp(parseSignUp(body));
    return setSessionCookie(request, jsonNoStore({ user: publicUser(user) }, { status: 201 }), user);
  } catch (error) {
    return handleApiError(error);
  }
}
