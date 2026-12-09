// Conventional commit titles (https://www.conventionalcommits.org): `type(scope): text`.
// PRs are squash-merged with the PR title as the commit subject, so every PR
// title follows this. .github/workflows/pr-title.yml checks it on GitHub and
// .claude/hooks/guard-main.mjs before an agent opens a PR.
// No imports: the hook loads this file with Node's built-in type stripping.

/** feat and fix reach the What's New page (lib/changelog.ts); the rest are for developers. */
export const COMMIT_TYPES = ["feat", "fix", "perf", "refactor", "docs", "test", "ci", "build", "chore", "revert", "style"];

export type CommitTitle = { type: string; scope: string | null; breaking: boolean; text: string };

/** type, (scope), !, text */
const TITLE = /^([a-z]+)(?:\(([^()]+)\))?(!)?: (\S.*)$/;

/** The parts of a conventional commit title, or null when it isn't one. */
export function parseCommitTitle(title: string): CommitTitle | null {
  const match = TITLE.exec(title.trim());
  if (!match || !COMMIT_TYPES.includes(match[1])) return null;
  return { type: match[1], scope: match[2] ?? null, breaking: match[3] === "!", text: match[4].trim() };
}

export const TITLE_HELP =
  "PR titles are conventional commits, `type(scope): text`, because the title becomes the commit on main " +
  `and feat/fix titles appear on the What's New page. Types: ${COMMIT_TYPES.join(", ")}. ` +
  'Example: "feat(tournament): group matches can be played in any order".';
