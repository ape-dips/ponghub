import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { SiteAdminService, requireSiteAdmin } from "@/lib/server/accounts/siteAdminService";

// Removes a site admin made from the UI (#324). PONGHUB_SITE_ADMINS ones are
// set on the server (409), and you can't remove yourself unless the env keeps
// you one (409). Site admins only. Behind the accounts toggle.
export async function DELETE(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const caller = await requireSiteAdmin(request);
    const { userId } = await params;
    await new SiteAdminService().remove(userId, caller);
    return jsonNoStore({ removed: userId });
  } catch (error) {
    return handleApiError(error);
  }
}
