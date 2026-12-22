import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { SiteAdminService, requireSiteAdmin } from "@/lib/server/accounts/siteAdminService";

// Accounts to pick from when adding a site admin (#324): ?q= filters by name, never
// by email, and no email is in the answer (#470). Site admins only. Behind the accounts toggle.
export async function GET(request: Request) {
  try {
    await requireSiteAdmin(request);
    const query = new URL(request.url).searchParams.get("q") ?? "";
    return jsonNoStore({ accounts: await new SiteAdminService().accounts(query) });
  } catch (error) {
    return handleApiError(error);
  }
}
