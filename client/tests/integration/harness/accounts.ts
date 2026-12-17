// A browser for the account routes: keeps the cookies the server sets and sends
// them back, with an Origin header like a real page would. HTTP only, like the
// rest of the harness.
import { request, type ApiResponse, type HttpMethod } from "./api";

export type Membership = { leagueId: string; name: string; role: "admin" | "member" };
export type AccountUser = { id: string; name: string; email: string | null; siteAdmin: boolean; memberships: Membership[] };
export type AccountBody = { user?: AccountUser | null; error?: string };

export const NORA = { email: "nora@nordlys.test", password: "correct horse battery", name: "Nora" };

export function browser({ origin = "http://localhost", ip = "203.0.113.20" } = {}) {
  const jar = new Map<string, string>();

  async function send<T = AccountBody>(method: HttpMethod, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
    const headers: Record<string, string> = { "x-real-ip": ip };
    if (origin) headers.Origin = origin;
    if (jar.size) headers.Cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
    // Last, so a test can send a request from another site with this browser's cookie.
    Object.assign(headers, extraHeaders);
    const res: ApiResponse<T> = await request<T>(method, new URL(path, origin || "http://localhost").href, { body, headers });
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

  return {
    send,
    /** The first cookie whose name matches, as `name=value`, or null. */
    held,
    get:<T = AccountBody>(path: string) => send<T>("GET", path),
    post: <T = AccountBody>(path: string, body?: unknown) => send<T>("POST", path, body),
    signUp: (account: Partial<typeof NORA> & { inviteCode?: unknown } = {}) => send("POST", "/backend/auth/signup", { ...NORA, ...account }),
    signIn: (email = NORA.email, password = NORA.password) => send("POST", "/backend/auth/signin", { email, password }),
    session: () => send("GET", "/backend/auth/session"),
    /** The session cookie's `name=value`, or null when signed out. */
    get cookie() {
      return held(/ponghub_session$/);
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
