import { createAuthClient } from "better-auth/react";

// Better Auth's client (#355), the documented way for React
// (https://better-auth.com/docs/concepts/client). Our auth routes live under
// /backend/auth, not Better Auth's default /api/auth (lib/server/accounts/betterAuth.ts);
// with no baseURL it calls the page's own origin. accountApi.ts imports this
// module when it's first used, so pages with the accounts toggle off never load it.
export const authClient = createAuthClient({ basePath: "/backend/auth" });
