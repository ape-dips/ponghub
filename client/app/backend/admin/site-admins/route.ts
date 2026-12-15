import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { SiteAdminService, parseUserId, requireSiteAdmin } from "@/lib/server/accounts/siteAdminService";
import { BadRequestError } from "@/lib/server/errors";

// The site admins (#324): GET lists them (PONGHUB_SITE_ADMINS ones with
// fromEnv: true), POST makes an existing account one. Site admins only.
// Behind the accounts toggle.
export async function GET(request: Request) {
  try {
    await requireSiteAdmin(request);
    return jsonNoStore({ siteAdmins: await new SiteAdminService().list() });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const caller = await requireSiteAdmin(request);
    const body = await request.json().catch(() => {
      throw new BadRequestError("Send the account as JSON");
    });
    const siteAdmin = await new SiteAdminService().add(parseUserId(body), caller.id);
    return jsonNoStore({ siteAdmin });
  } catch (error) {
    return handleApiError(error);
  }
}
