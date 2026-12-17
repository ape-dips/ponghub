import "server-only";

import { toNextJsHandler } from "better-auth/next-js";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { auth } from "@/lib/server/accounts/betterAuth";
import { jsonError } from "@/lib/server/http";

// Better Auth's endpoints at app/backend/auth/[...all] (#353). Like every account
// route they don't exist while the accounts toggle is off, and like every API
// answer they're never cached. The static routes next to the catch-all (login,
// signup, me, ...) win over it, so they keep working unchanged.

type Handler = (request: Request) => Promise<Response>;

function behindToggle(handler: Handler): Handler {
  return async (request) => {
    if (!isFeatureEnabled("accounts")) return jsonError("Not found", 404);
    const response = await handler(request);
    // A copy, since a Response's headers may be read-only.
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}

const handlers = toNextJsHandler(auth);

export const GET = behindToggle(handlers.GET);
export const POST = behindToggle(handlers.POST);
