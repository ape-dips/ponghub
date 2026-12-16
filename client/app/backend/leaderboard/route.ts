import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { requireAccountsEnabled } from "@/lib/server/accounts/session";
import { combinedLeaderboard } from "@/lib/server/combinedLeaderboard";

// The combined Leaderboard (#333): every league's players, each with their own
// league's rating. Public, like every read; 404 while the accounts toggle is off.
export async function GET() {
  try {
    requireAccountsEnabled();
    const { rows, leagues } = await combinedLeaderboard();
    return jsonNoStore({ rows, leagues: leagues.map(({ id, name }) => ({ id, name })) });
  } catch (error) {
    return handleApiError(error);
  }
}
