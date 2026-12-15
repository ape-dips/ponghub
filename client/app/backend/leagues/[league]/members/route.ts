import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { groupAdminRequest } from "@/lib/server/groupAdmin";
import { MemberService } from "@/lib/server/accounts/members";

// A league's members with their emails and roles (#264), for its admins and
// site admins only. Behind the accounts toggle.
export async function GET(request: Request, { params }: { params: Promise<{ league: string }> }) {
  try {
    const { group } = await groupAdminRequest(request, (await params).league);
    return jsonNoStore({ members: await new MemberService().list(group.id) });
  } catch (error) {
    return handleApiError(error);
  }
}
