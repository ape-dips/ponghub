// A browser for the account routes: keeps the cookies the server sets and sends
// them back, with an Origin header like a real page would. HTTP only, like the
// rest of the harness. Signing up and in goes through Better Auth's endpoints
// (#356), on the app's own origin (BETTER_AUTH_URL in vitest.config.ts), which
// Better Auth trusts. A test file that imports this creates Better Auth's tables
// before its first test (migrateAuthDatabase in authDatabase.ts), so the time
// that takes isn't counted against the test.
import { beforeAll } from "vitest";
import { request, type ApiResponse, type HttpMethod } from "./api";
import { migrateAuthDatabase } from "./authDatabase";

beforeAll(migrateAuthDatabase);
import { linkSince, outboxSize } from "./outbox";
import { testPassword } from "../../fixtures/passwords";

export type Membership = { leagueId: string; name: string; role: "admin" | "member"; playerId?: number };
export type AccountUser = { id: string; name: string; email: string | null; siteAdmin: boolean; memberships: Membership[] };
export type AccountBody = { user?: AccountUser | null; error?: string };
/** What Better Auth answers when it refuses: its error code and message. */
export type AuthErrorBody = { code?: string; message?: string };

export const APP_ORIGIN = "http://localhost:3000";

export const NORA = { email: "nora@nordlys.test", password: testPassword(), name: "Nora" };

type SignUp = Partial<typeof NORA> & { inviteCode?: unknown };

export function browser({ origin = APP_ORIGIN, ip = "203.0.113.20" } = {}) {
  const jar = new Map<string, string>();

  async function send<T = AccountBody>(method: HttpMethod, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
    const headers: Record<string, string> = { "x-real-ip": ip };
    if (origin) headers.Origin = origin;
    if (jar.size) headers.Cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
    // Last, so a test can send a request from another site with this browser's cookie.
    Object.assign(headers, extraHeaders);
    const res: ApiResponse<T> = await request<T>(method, new URL(path, origin || APP_ORIGIN).href, { body, headers });
    for (const setCookie of res.headers.getSetCookie()) {
      const [pair] = setCookie.split(";");
      const [name, ...value] = pair.split("=");
      if (/max-age=0(;|$)/i.test(setCookie)) jar.delete(name);
      else jar.set(name, value.join("="));
    }
    return res;
  }

  const held = (match: RegExp) => {
    const entry = [...jar].find(([name]) => match.test(name));
    return entry ? `${entry[0]}=${entry[1]}` : null;
  };

  const session = () => send("GET", "/backend/auth/session");

  return {
    send,
    /** The first cookie whose name matches, as `name=value`, or null. */
    held,
    get: <T = AccountBody>(path: string) => send<T>("GET", path),
    post: <T = AccountBody>(path: string, body?: unknown) => send<T>("POST", path, body),
    /**
     * Signs up with Better Auth (Nora unless told otherwise), opens the
     * verification link it emails, which signs the browser in, and answers our
     * session route: `{ user }`. When Better Auth refuses the sign-up (a wrong
     * invite code, a short password), its own answer instead. An email that
     * already has an account gets no link, so the browser stays signed out.
     */
    async signUp(account: SignUp = {}): Promise<ApiResponse<AccountBody & AuthErrorBody>> {
      await migrateAuthDatabase();
      const body = { ...NORA, ...account };
      const since = outboxSize();
      const res = await send<AccountBody & AuthErrorBody>("POST", "/backend/auth/sign-up/email", body);
      if (res.status !== 200) return res;
      const link = linkSince(since, body.email);
      if (link) await send("GET", link);
      return session();
    },
    /** Signs in with Better Auth: 200 with Better Auth's user, 401 for a wrong email or password. */
    async signIn(email = NORA.email, password = NORA.password) {
      await migrateAuthDatabase();
      return send<AuthErrorBody & { user?: { id: string } }>("POST", "/backend/auth/sign-in/email", { email, password });
    },
    signOut: () => send("POST", "/backend/auth/sign-out", {}),
    /** Our session route, which the UI reads: `{ user }` with leagues, or `{ user: null }`. */
    session,
    /** Better Auth's session cookie's `name=value`, or null when signed out. */
    get cookie() {
      return held(/session_token$/);
    },
    /** The GitHub sign-in state cookie's `name=value`, or null. */
    get oauthCookie() {
      return held(/ponghub_oauth$/);
    },
    /** Sets or replaces a cookie by hand, the way another site can't. */
    setCookie(name: string, value: string) {
      jar.set(name, value);
    },
  };
}
