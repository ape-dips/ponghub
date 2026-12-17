import { NextResponse, type NextRequest } from "next/server";
import { newNonce, pageCsp } from "@/lib/securityHeaders";

/**
 * A nonce-based Content-Security-Policy on every page (#362), the way the
 * Next.js 16 CSP guide does it. Next.js reads the nonce from the request's CSP
 * header and puts it on its scripts. Every page already renders per request
 * (the root layout reads the theme cookie), so the nonce costs no static
 * rendering. API routes get their CSP and every route the other security
 * headers from next.config.ts.
 */
export function proxy(request: NextRequest) {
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
