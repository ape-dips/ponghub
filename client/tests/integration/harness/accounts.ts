// A browser for the account routes: keeps the session cookie the server sets
// and sends it back, with an Origin header like a real page would. HTTP only,
// like the rest of the harness.
import { request, type ApiResponse, type HttpMethod } from "./api";

export type Membership = { groupId: string; slug: string; name: string; role: "admin" | "member" };
export type AccountUser = { id: string; name: string; email: string; siteAdmin: boolean; memberships: Membership[] };
export type AccountBody = { user?: AccountUser | null; error?: string };

export const PAM = { email: "pam@dunder.test", password: "correct horse battery", name: "Pam" };

export function browser({ origin = "http://localhost", ip = "203.0.113.20" } = {}) {
  let cookie: string | null = null;

  async function send<T = AccountBody>(method: HttpMethod, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
    const headers: Record<string, string> = { "x-real-ip": ip };
    if (origin) headers.Origin = origin;
    if (cookie) headers.Cookie = cookie;
    // Last, so a test can send a request from another site with this browser's cookie.
    Object.assign(headers, extraHeaders);
    const res: ApiResponse<T> = await request<T>(method, new URL(path, origin || "http://localhost").href, { body, headers });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const [pair] = setCookie.split(";");
      cookie = /max-age=0(;|$)/i.test(setCookie) ? null : pair;
    }
    return res;
  }

  return {
    send,
    get: <T = AccountBody>(path: string) => send<T>("GET", path),
    post: <T = AccountBody>(path: string, body?: unknown) => send<T>("POST", path, body),
    signUp: (account: Partial<typeof PAM> & { inviteCode?: unknown } = {}) => send("POST", "/backend/auth/signup", { ...PAM, ...account }),
    signIn: (email = PAM.email, password = PAM.password) => send("POST", "/backend/auth/signin", { email, password }),
    session: () => send("GET", "/backend/auth/session"),
    /** The `name=value` the browser holds, or null when signed out. */
    get cookie() {
      return cookie;
    },
  };
}
