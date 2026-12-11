import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { UserService, normalizeEmail } from "@/lib/server/accounts/users";
import { GroupService } from "@/lib/server/groupService";
import { requireAccountsEnabled, requireSameOrigin, setSessionCookie } from "@/lib/server/accounts/session";
import { SignInAttempts } from "@/lib/server/accounts/attempts";
import { clientIp } from "@/lib/server/services/loginAttempts";
import { BadRequestError } from "@/lib/server/errors";

// Signs in with email and password (#261). Behind the accounts toggle.
export async function POST(request: Request) {
  try {
    requireAccountsEnabled();
    requireSameOrigin(request);
    const { email: rawEmail, password } = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const email = normalizeEmail(rawEmail);
    if (!email || typeof password !== "string" || !password) {
      throw new BadRequestError("Enter your email and password");
    }

    // Checked before the password, so a blocked caller learns nothing from its guesses.
    const ip = clientIp(request);
    const attempts = new SignInAttempts();
    const waitMs = await attempts.blockedFor(ip, email);
    if (waitMs > 0) {
      const minutes = Math.ceil(waitMs / 60_000);
      const response = jsonNoStore(
        { error: `Too many wrong attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` },
        { status: 429 },
      );
      response.headers.set("Retry-After", String(Math.ceil(waitMs / 1000)));
      return response;
    }

    const user = await new UserService().signIn(email, password);
    if (!user) {
      await attempts.failed(ip, email);
      return jsonNoStore({ error: "Wrong email or password" }, { status: 401 });
    }
    await attempts.succeeded(ip, email);
    return setSessionCookie(request, jsonNoStore({ user: await new GroupService().sessionUser(user) }), user);
  } catch (error) {
    return handleApiError(error);
  }
}
