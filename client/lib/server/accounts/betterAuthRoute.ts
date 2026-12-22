import "server-only";

import { toNextJsHandler } from "better-auth/next-js";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { auth } from "@/lib/server/accounts/betterAuth";
import { runDeletion } from "@/lib/server/accounts/deletionLock";
import { isSocialProvider, providerCredentials } from "@/lib/server/accounts/socialProviders";
import { jsonError } from "@/lib/server/http";

// Better Auth's endpoints at app/backend/auth/[...all] (#353). Like every account
// route they don't exist while the accounts toggle is off, and like every API
// answer they're never cached. The static routes next to the catch-all (login,
// me, ...) win over it, so they keep working unchanged. A social sign-in's
// endpoints (#359, #360) don't exist either while that provider is off, e.g. on
// a preview: starting it, connecting it and its callback.

type Handler = (request: Request) => Promise<Response>;

const BASE_PATH = "/backend/auth";

/** Whether a social provider is on now. Better Auth only has the ones on when it was built. */
const isOn = (provider: string) => isSocialProvider(provider) && providerCredentials(provider) !== null;

/** The social provider a request is for ("" when it names none), or null when it isn't a social sign-in. */
async function socialProviderOf(request: Request): Promise<string | null> {
  const path = new URL(request.url).pathname.slice(BASE_PATH.length);
  const callback = path.match(/^\/callback\/([^/]+)$/);
  if (callback) return callback[1];
  if (request.method !== "POST" || (path !== "/sign-in/social" && path !== "/link-social")) return null;
  const body: unknown = await request.clone().json().catch(() => null);
  const provider = body && typeof body === "object" ? (body as { provider?: unknown }).provider : undefined;
  return typeof provider === "string" ? provider : "";
}

const isDeleteUser = (request: Request) =>
  request.method === "POST" && new URL(request.url).pathname === `${BASE_PATH}/delete-user`;

function behindToggle(handler: Handler): Handler {
  return async (request) => {
    if (!isFeatureEnabled("accounts")) return jsonError("Not found", 404);
    const provider = await socialProviderOf(request);
    if (provider !== null && !isOn(provider)) return jsonError("Not found", 404);
    // Deleting an account holds the account lock from beforeDelete to afterDelete,
    // and runDeletion() frees it when the request ends, even if the delete failed (#448).
    const response = isDeleteUser(request) ? await runDeletion(() => handler(request)) : await handler(request);
    // A copy, since a Response's headers may be read-only.
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}

const handlers = toNextJsHandler(auth);

export const GET = behindToggle(handlers.GET);
export const POST = behindToggle(handlers.POST);
