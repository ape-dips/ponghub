import { NextResponse, type NextRequest } from "next/server";
import { newNonce, pageCsp } from "@/lib/securityHeaders";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { leagueHref, legacyLeaguePath } from "@/lib/leaguePaths";
import { legacyMovedTo } from "@/lib/server/legacyMove";

/**
 * Before any page renders:
 *
 * - Once the legacy league has moved to a normal league (#413), its pages
 *   redirect (308) to the same page in that league (#414). Only its own URLs
 *   read the move's record, one Redis read each; with the accounts toggle off
 *   nothing is read and nothing redirects. Here rather than in the pages, so
 *   pages under a loading boundary still answer with a real redirect.
 * - A nonce-based Content-Security-Policy on every page (#362), the way the
 *   Next.js 16 CSP guide does it. Next.js reads the nonce from the request's CSP
 *   header and puts it on its scripts. Every page already renders per request
 *   (the root layout reads the theme cookie), so the nonce costs no static
 *   rendering. API routes get their CSP and every route the other security
 *   headers from next.config.ts.
 */
export async function proxy(request: NextRequest) {
  const legacyPath = isFeatureEnabled("accounts") ? legacyLeaguePath(request.nextUrl.pathname) : null;
  if (legacyPath !== null) {
    const movedTo = await legacyMovedTo();
    if (movedTo) {
      const target = new URL(leagueHref(movedTo, legacyPath), request.url);
      target.search = request.nextUrl.search;
      return NextResponse.redirect(target, 308);
    }
  }

  const csp = pageCsp(newNonce(), {
    dev: process.env.NODE_ENV === "development",
    https: Boolean(process.env.VERCEL),
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      // As in the guide: not the API (/backend), built assets or the favicon,
      // and not prefetches.
      source: "/((?!backend|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
