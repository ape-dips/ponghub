// The league API of one group (#265): /backend/group/<slug>/... instead of
// /backend/... . HTTP only, like the rest of the harness.
import { request, type HttpMethod } from "./api";
import type { Browser } from "./groups";

/** `/backend/players` in the group at `slug`: `/backend/group/<slug>/players`. */
export const groupPath = (slug: string, path: string) => `/backend/group/${slug}${path.replace(/^\/backend/, "")}`;

type Sender = Pick<Browser, "send">;

// Without a browser the requests go out anonymously.
const anonymousSender: Sender = {
  send: (method, path, body) => request(method, path, { body }),
} as Sender;

/** A client for one group's league routes, signed in as `who` or anonymous. */
export function inGroup(slug: string, who: Sender = anonymousSender) {
  const send = <T>(method: HttpMethod, path: string, body?: unknown) => who.send<T>(method, groupPath(slug, path), body);
  return {
    send,
    get: <T = unknown>(path: string) => send<T>("GET", path),
    post: <T = unknown>(path: string, body?: unknown) => send<T>("POST", path, body),
    put: <T = unknown>(path: string, body?: unknown) => send<T>("PUT", path, body),
    patch: <T = unknown>(path: string, body?: unknown) => send<T>("PATCH", path, body),
    delete: <T = unknown>(path: string) => send<T>("DELETE", path),
  };
}
