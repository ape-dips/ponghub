// Who may change what (#257, #263): the least role each action needs in its
// league. Pure and client-importable: the server enforces it (requireRole in
// lib/server/accounts/permissions.ts), and the browser reads it to say which
// role a write needs before sending it (#267).

export type GroupRole = "admin" | "member";
export type Level = GroupRole | "siteAdmin";

/** The least role each action needs in its league. Site admins may do anything anywhere. */
export const PERMISSIONS = {
  "match.record": "member",
  "match.update": "member",
  "tournamentMatch.record": "member",
  "match.delete": "admin",
  "player.create": "admin",
  "player.update": "admin",
  "player.delete": "admin",
  "tournament.create": "admin",
  "tournament.update": "admin",
  "tournament.delete": "admin",
  "admin.export": "siteAdmin",
} as const satisfies Record<string, Level>;

export type Action = keyof typeof PERMISSIONS;

const RANK: Record<Level, number> = { member: 1, admin: 2, siteAdmin: 3 };

/** Whether `level` (a role in the league, or site admin) may do `action`. No role: never. */
export function levelAllows(level: Level | null, action: Action): boolean {
  return level !== null && RANK[level] >= RANK[PERMISSIONS[action]];
}

/** Why a league's last admin can't become a member or be removed (#264): the server's 409 and the settings page say the same. */
export const LAST_ADMIN_MESSAGE = "A league needs at least one admin. Make someone else an admin first.";

/** What a refused write says: the role it needs. The server's 403 says the same. */
export function refusalMessage(action: Action): string {
  const needed = PERMISSIONS[action];
  if (needed === "member") return "Only members of this league can do that";
  if (needed === "admin") return "Only league admins can do that";
  return "Only site admins can do that";
}
