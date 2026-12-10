import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { groupAdminRequest } from "@/lib/server/groupAdmin";
import { GroupService } from "@/lib/server/groupService";

// A group's invite code (#264), for its admins and site admins. GET reads it
// (today's league shows the shared code until it has its own), POST replaces
// it with a new random one. Behind the accounts toggle.

type Context = { params: Promise<{ slug: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { group } = await groupAdminRequest(request, (await params).slug);
    return jsonNoStore(new GroupService().inviteOf(group));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { group } = await groupAdminRequest(request, (await params).slug);
    return jsonNoStore(await new GroupService().rotateInvite(group.id));
  } catch (error) {
    return handleApiError(error);
  }
}
