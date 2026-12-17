// Calls route handlers the way Next does: a real Request in, a Response out.
// Routes are discovered from the file system, so a new route under
// app/backend/ is reachable (and covered by the auth sweep) automatically.

import { settleAfterTasks } from "./after";

type Params = Record<string, string | string[]>;
type Handler = (request: Request, context: { params: Promise<Params> }) => Promise<Response>;
type RouteModule = Partial<Record<HttpMethod, Handler>>;
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

const modules = import.meta.glob("/app/backend/**/route.ts", { eager: true }) as Record<string, RouteModule>;

export type Route = { pattern: string; segments: string[]; module: RouteModule };

export const routes: Route[] = Object.entries(modules).map(([file, module]) => {
  const pattern = file.replace(/^\/app/, "").replace(/\/route\.ts$/, "");
  return { pattern, segments: pattern.split("/").filter(Boolean), module };
});

export const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

// Like Next, a static segment wins over a dynamic one at the same place, and a
// dynamic one over a catch-all: /backend/leagues/join is the join route, not
// /backend/leagues/[league], and /backend/auth/login isn't /backend/auth/[...all].
const catchAll = (segment: string) => segment.match(/^\[\.\.\.(.+)\]$/)?.[1];
const rank = (segment: string) => (catchAll(segment) ? 2 : segment.startsWith("[") ? 1 : 0);
const bySpecificity = [...routes].sort((a, b) => {
  for (let i = 0; i < Math.min(a.segments.length, b.segments.length); i++) {
    const order = rank(a.segments[i]) - rank(b.segments[i]);
    if (order !== 0) return order;
  }
  return 0;
});

function resolve(pathname: string): { route: Route; params: Params } {
  const parts = pathname.split("/").filter(Boolean);
  for (const route of bySpecificity) {
    const rest = catchAll(route.segments.at(-1) ?? "");
    const fixed = rest ? route.segments.slice(0, -1) : route.segments;
    if (rest ? parts.length <= fixed.length : parts.length !== fixed.length) continue;
    const params: Params = {};
    if (rest) params[rest] = parts.slice(fixed.length).map(decodeURIComponent);
    const matches = fixed.every((segment, i) => {
      const dynamic = segment.match(/^\[(.+)\]$/);
      if (dynamic) {
        params[dynamic[1]] = decodeURIComponent(parts[i]);
        return true;
      }
      return segment === parts[i];
    });
    if (matches) return { route, params };
  }
  throw new Error(`No route handler for ${pathname}`);
}

export type ApiResponse<T = unknown> = { status: number; headers: Headers; body: T };

export async function request<T = unknown>(
  method: HttpMethod,
  path: string,
  options: { body?: unknown; token?: string | null; headers?: Record<string, string> } = {},
): Promise<ApiResponse<T>> {
  const url = new URL(path, "http://localhost");
  const { route, params } = resolve(url.pathname);
  const handler = route.module[method];
  if (!handler) {
    // Next answers 405 for a method the route doesn't export.
    return { status: 405, headers: new Headers(), body: undefined as T };
  }
  const headers = new Headers(options.headers);
  if (options.token) headers.set("X-Ponghub-Token", options.token);
  let body: BodyInit | undefined;
  if (options.body instanceof Uint8Array) {
    // Binary uploads (audio) go as they are, with the caller's Content-Type.
    body = new Blob([options.body as Uint8Array<ArrayBuffer>]);
  } else if (options.body !== undefined && method !== "GET") {
    headers.set("Content-Type", "application/json");
    body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
  }
  const response = await handler(new Request(url, { method, headers, body }), {
    params: Promise.resolve(params),
  });
  const text = await response.text();
  // What the route left for after the response (next/server's after(), harness/after.ts).
  await settleAfterTasks();
  let parsed: unknown = undefined;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, headers: response.headers, body: parsed as T };
}

export const SHARED_SECRET = "integration-secret";

/** Logs in through the real login route and returns a client bound to the token. */
export async function login() {
  const res = await request<{ token: string }>("POST", "/backend/auth/login", {
    body: { code: SHARED_SECRET },
  });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return authedClient(res.body.token);
}

export function authedClient(token: string | null) {
  return {
    token,
    get: <T = unknown>(path: string) => request<T>("GET", path, { token }),
    post: <T = unknown>(path: string, body?: unknown) => request<T>("POST", path, { body, token }),
    put: <T = unknown>(path: string, body?: unknown) => request<T>("PUT", path, { body, token }),
    patch: <T = unknown>(path: string, body?: unknown) => request<T>("PATCH", path, { body, token }),
    delete: <T = unknown>(path: string) => request<T>("DELETE", path, { token }),
  };
}

export const anonymous = authedClient(null);
