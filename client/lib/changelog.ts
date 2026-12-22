// The What's New page: the feat and fix commits on main, read from git when the
// site is built (next.config.ts) and shown newest first, grouped by month.
// Pure and client-importable; lib/server/changelog.ts loads the built list.
import { parseCommitTitle } from "./conventionalCommits";

export type ChangeKind = "new" | "fix";

export type ChangelogEntry = {
  sha: string;
  /** Commit date, "2026-12-08". */
  date: string;
  kind: ChangeKind;
  /** From the commit scope, "Tournament"; null without one. */
  area: string | null;
  text: string;
};

/** A changelog line rewritten after its commit was merged, or null to hide the commit. */
export type ChangelogEdit = { kind: ChangeKind; text: string; area?: string } | null;

export type Commit = { sha: string; date: string; subject: string; body: string };

/** `git log --format` for parseGitLog: fields split by \x1f, commits by \x1e. */
export const GIT_LOG_FORMAT = "%H%x1f%cs%x1f%s%x1f%b%x1e";

/** Scopes that are never news for players, even on a fix: dependency bumps and the agents' own tooling. */
const HIDDEN_SCOPES = new Set(["deps", "deps-dev", "harness"]);

/** Scopes whose plain name isn't what players read: "Ui" would look like a typo, "A11y" like jargon. */
const AREA_NAMES: Record<string, string> = { ui: "UI", a11y: "Accessibility" };

/**
 * "Changelog: <text>" in the PR description replaces the line; "Changelog: skip" hides it.
 * PR descriptions wrap long lines, so the text runs on over the next lines up to a blank
 * line, a heading, a list item or a trailer ("Co-authored-by: …").
 */
const OVERRIDE = /^Changelog:[ \t]*(\S.*(?:\n(?![ \t]*$|[ \t]*[#*-]|[\w-]+:[ \t]).*)*)/im;

/** Trailing PR references: " (#244)", " (#139, #141) (#244)". */
const PR_REFS = /(?:\s*\(#\d+(?:,\s*#\d+)*\))+$/;

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const areaName = (scope: string) => AREA_NAMES[scope] ?? sentence(scope.replace(/[-_]+/g, " "));

function findEdit(edits: Record<string, ChangelogEdit>, sha: string): ChangelogEdit | undefined {
  const key = Object.keys(edits).find((prefix) => prefix.length >= 7 && sha.startsWith(prefix));
  return key === undefined ? undefined : edits[key];
}

/** The commit's line on the page, or null when players don't need to hear about it. */
export function changelogEntry(commit: Commit, edits: Record<string, ChangelogEdit> = {}): ChangelogEntry | null {
  const { sha, date } = commit;
  const edit = findEdit(edits, sha);
  if (edit !== undefined) return edit && { sha, date, kind: edit.kind, area: edit.area ?? null, text: edit.text };

  const title = parseCommitTitle(commit.subject);
  if (!title || (title.type !== "feat" && title.type !== "fix")) return null;
  if (title.scope && HIDDEN_SCOPES.has(title.scope)) return null;
  const kind: ChangeKind = title.type === "feat" ? "new" : "fix";

  const override = OVERRIDE.exec(commit.body)?.[1].replace(/\s+/g, " ").trim();
  if (override?.toLowerCase() === "skip") return null;
  if (override) return { sha, date, kind, area: null, text: sentence(override) };
  return { sha, date, kind, area: title.scope && areaName(title.scope), text: sentence(title.text.replace(PR_REFS, "")) };
}

/** Changelog entries from `git log --format=${GIT_LOG_FORMAT}` output, keeping commits from `since` on. */
export function parseGitLog(raw: string, since: string, edits: Record<string, ChangelogEdit> = {}): ChangelogEntry[] {
  return raw
    .split("\x1e")
    .map((record) => record.replace(/^\s+/, ""))
    .filter(Boolean)
    .map((record) => {
      const [sha = "", date = "", subject = "", body = ""] = record.split("\x1f");
      return { sha, date, subject, body };
    })
    .filter((commit) => commit.date >= since)
    .map((commit) => changelogEntry(commit, edits))
    .filter((entry): entry is ChangelogEntry => entry !== null);
}

export type ChangelogMonth = { month: string; label: string; entries: ChangelogEntry[] };

const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** Entries (newest first) grouped by month: "December 2026". */
export function groupByMonth(entries: ChangelogEntry[]): ChangelogMonth[] {
  const months: ChangelogMonth[] = [];
  for (const entry of entries) {
    const month = entry.date.slice(0, 7);
    if (months.at(-1)?.month !== month) {
      months.push({ month, label: monthFormat.format(new Date(`${month}-01T00:00:00Z`)), entries: [] });
    }
    months.at(-1)!.entries.push(entry);
  }
  return months;
}
