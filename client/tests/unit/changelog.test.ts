import { describe, expect, it } from "vitest";
import { changelogEntry, groupByMonth, parseGitLog, type ChangelogEntry, type Commit } from "@/lib/changelog";
import { parseCommitTitle } from "@/lib/conventionalCommits";

const SHA = "4468305a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
const commit = (subject: string, body = "", extra: Partial<Commit> = {}): Commit => ({ sha: SHA, date: "2026-12-08", subject, body, ...extra });

describe("parseCommitTitle", () => {
  it.each([
    ["feat: show more matches", { type: "feat", scope: null, breaking: false, text: "show more matches" }],
    ["fix(history): keep the filters", { type: "fix", scope: "history", breaking: false, text: "keep the filters" }],
    ["feat(api)!: drop v1", { type: "feat", scope: "api", breaking: true, text: "drop v1" }],
    ["chore(deps-dev): bump jsdom from 30 to 31 in /client", { type: "chore", scope: "deps-dev", breaking: false, text: "bump jsdom from 30 to 31 in /client" }],
  ])("reads %s", (title, expected) => {
    expect(parseCommitTitle(title)).toEqual(expected);
  });

  it.each(["Fix stuff", "feature: x", "feat:missing space", "feat(): empty scope", "feat: ", "ci+test: two types", "Feat: capital type"])(
    "rejects %s",
    (title) => {
      expect(parseCommitTitle(title)).toBeNull();
    },
  );
});

describe("changelogEntry", () => {
  it("turns a feat into a New line, with the scope as its area and the PR numbers dropped", () => {
    expect(changelogEntry(commit("feat(tournament): top seeds head the groups (#139, #141) (#247)"))).toEqual({
      sha: SHA,
      date: "2026-12-08",
      kind: "new",
      area: "Tournament",
      text: "Top seeds head the groups",
    });
  });

  it("turns a fix into a Fix line and names multi-word scopes", () => {
    expect(changelogEntry(commit("fix(match-form): keep the score (#12)"))).toMatchObject({ kind: "fix", area: "Match form", text: "Keep the score" });
  });

  it.each(["chore: daily KV backup", "docs: rules", "test(e2e): fix a flake", "fix(deps): bump next", "Groups tournaments: any order (#239)"])(
    "leaves out %s",
    (subject) => {
      expect(changelogEntry(commit(subject))).toBeNull();
    },
  );

  it("uses a Changelog: line from the PR description instead of the title, without an area", () => {
    const body = "Some details.\n\nChangelog: groups now list their top seed first\n\n## Try it after merge";
    expect(changelogEntry(commit("feat(tournament): reorder group cards", body))).toMatchObject({ area: null, text: "Groups now list their top seed first" });
  });

  it("reads a Changelog: line the PR description wrapped onto the next lines, up to the blank line", () => {
    const body = "Details.\n\nChangelog: Settings shows your sign-in methods: connect Google or\nGitHub, add a password, or disconnect one\n\n## What changed";
    expect(changelogEntry(commit("feat(accounts): sign-in methods", body))?.text).toBe(
      "Settings shows your sign-in methods: connect Google or GitHub, add a password, or disconnect one",
    );
  });

  it("stops a wrapped Changelog: line at a trailer, heading or list item", () => {
    const body = "Changelog: groups list their top seed first\nCo-authored-by: Someone <a@example.com>\n- a bullet\n## Heading";
    expect(changelogEntry(commit("feat(tournament): x", body))?.text).toBe("Groups list their top seed first");
  });

  it.each([
    ["fix(ui): design pass on tournaments", "UI"],
    ["feat(a11y): keyboard focus never hides", "Accessibility"],
  ])("names the scope of %s for players", (subject, area) => {
    expect(changelogEntry(commit(subject))?.area).toBe(area);
  });

  it("leaves out the agent harness, which is no news for players", () => {
    expect(changelogEntry(commit("fix(harness): cap Vitest's worker threads locally"))).toBeNull();
  });

  it("hides the commit with Changelog: skip", () => {
    expect(changelogEntry(commit("fix: a typo nobody saw", "changelog: Skip"))).toBeNull();
  });

  it("applies an edit by sha prefix, even to a title that isn't a conventional commit", () => {
    const edits = { "4468305": { kind: "new" as const, area: "Tournaments", text: "Top seeds head one group each" } };
    expect(changelogEntry(commit("Groups: whatever (#247)"), edits)).toEqual({
      sha: SHA,
      date: "2026-12-08",
      kind: "new",
      area: "Tournaments",
      text: "Top seeds head one group each",
    });
    expect(changelogEntry(commit("feat: a thing"), { "4468305": null })).toBeNull();
  });

  it("ignores edit keys shorter than 7 characters", () => {
    expect(changelogEntry(commit("feat: a thing"), { "4468": null })).toMatchObject({ text: "A thing" });
  });
});

describe("parseGitLog", () => {
  const record = (sha: string, date: string, subject: string, body = "") => `${sha}\x1f${date}\x1f${subject}\x1f${body}\x1e`;

  it("keeps the feat and fix commits from the start date on, newest first", () => {
    const raw = [
      record("c".repeat(40), "2026-12-09", "feat(history): show more", "Line one\nChangelog: History pages through matches\n"),
      `\n${record("b".repeat(40), "2026-12-08", "chore: daily KV backup")}`,
      `\n${record("a".repeat(40), "2026-11-30", "feat: older than the start")}`,
    ].join("");
    expect(parseGitLog(raw, "2026-12-01").map((e) => [e.date, e.kind, e.text])).toEqual([["2026-12-09", "new", "History pages through matches"]]);
  });

  it("is empty for empty output", () => {
    expect(parseGitLog("", "2026-12-01")).toEqual([]);
  });
});

describe("groupByMonth", () => {
  const entry = (date: string, text: string): ChangelogEntry => ({ sha: text, date, kind: "new", area: null, text });

  it("groups newest-first entries by month, keeping their order", () => {
    const months = groupByMonth([entry("2026-12-08", "b"), entry("2026-12-01", "a"), entry("2026-11-30", "z")]);
    expect(months.map((m) => [m.label, m.entries.map((e) => e.text)])).toEqual([
      ["December 2026", ["b", "a"]],
      ["November 2026", ["z"]],
    ]);
  });
});
