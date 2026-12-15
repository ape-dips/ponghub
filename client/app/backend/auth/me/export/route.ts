import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { SelfService, requireAccount } from "@/lib/server/accounts/selfService";

// Your account's data as a JSON download (#324): the account without hashes,
// your leagues and how you sign in. Behind the accounts toggle.
export async function GET(request: Request) {
  try {
    const user = await requireAccount(request);
    const data = await new SelfService().exportOf(user);
    return jsonNoStore(data, { headers: { "Content-Disposition": 'attachment; filename="ponghub-account.json"' } });
  } catch (error) {
    return handleApiError(error);
  }
}
