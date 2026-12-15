// The API of one league (#265, #323): /backend/league/<id>/... instead of
// /backend/... . HTTP only, like the rest of the harness.
import { request, type HttpMethod } from "./api";
import type { Browser } from "./leagues";

/** `/backend/players` in league `leagueId`: `/backend/league/<id>/players`. */
export const leaguePath = (leagueId: string, path: string) => `/backend/league/${leagueId}${path.replace(/^\/backend/, "")}`;

type Sender = Pick<Browser, "send">;

// Without a browser the requests go out anonymously.
const anonymousSender: Sender = {
  send: (method, path, body) => request(method, path, { body }),
} as Sender;

/** A client for one league's routes, signed in as `who` or anonymous. */
export function inLeague(leagueId: string, who: Sender = anonymousSender) {
  const send = <T>(method: HttpMethod, path: string, body?: unknown) => who.send<T>(method, leaguePath(leagueId, path), body);
  return {
    send,
    get: <T = unknown>(path: string) => send<T>("GET", path),
    post: <T = unknown>(path: string, body?: unknown) => send<T>("POST", path, body),
    put: <T = unknown>(path: string, body?: unknown) => send<T>("PUT", path, body),
    patch: <T = unknown>(path: string, body?: unknown) => send<T>("PATCH", path, body),
    delete: <T = unknown>(path: string) => send<T>("DELETE", path),
  };
}
