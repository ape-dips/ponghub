// Opens a page the way Next does before rendering it: through client/proxy.ts,
// which answers first for every page (#362, #414). A request in, a response
// out, like api.ts for the routes; pages themselves aren't rendered here.
import { NextRequest } from "next/server";
import { config, proxy } from "@/proxy";

export type PageResponse = { status: number; location: string | null };

/** What the proxy answers for `path` (with its query): a redirect's status and Location, or 200 when it lets the page render. */
export async function openPage(path: string): Promise<PageResponse> {
  const url = new URL(path, "http://localhost");
  if (!new RegExp(`^${config.matcher[0].source}$`).test(url.pathname)) throw new Error(`The proxy doesn't run for ${path}`);
  const response = await proxy(new NextRequest(url));
  const location = response.headers.get("Location");
  return { status: response.status, location: location && new URL(location).pathname + new URL(location).search };
}
