import { afterAll, describe, expect, it } from "vitest";
// The hook lives outside client/ because Claude Code runs it from .claude/hooks.
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blockReason, isMainCheckout, mergeAllowedIn } from "../../../.claude/hooks/guard-main.mjs";

const onFeature = (command: string) => blockReason(command, "task/12-thing");
const onMain = (command: string) => blockReason(command, "main");

describe("guard-main hook", () => {
  describe("merging a pull request", () => {
    it.each([
      "gh pr merge 194",
      "gh pr merge 194 --squash --delete-branch",
      "gh pr merge --auto --squash",
      "gh -R ape-dips/ponghub pr merge 12",
      "cd client && gh pr merge 12",
      "gh api -X PUT repos/ape-dips/ponghub/pulls/12/merge",
      `gh api graphql -f query='mutation { mergePullRequest(input: {pullRequestId: "x"}) { clientMutationId } }'`,
      `gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: {pullRequestId: "x"}) { clientMutationId } }'`,
    ])("blocks %s", (command) => {
      expect(onFeature(command)).toMatch(/merging is the owner's call/);
    });
  });

  describe("pushing to main", () => {
    it.each([
      "git push origin main",
      "git push origin master",
      "git push origin HEAD:main",
      "git push origin task/12-thing:main",
      "git push origin +main",
      "git push origin refs/heads/main",
      "git push --force origin HEAD:refs/heads/main",
      "git push origin --delete main",
      "git push origin :main",
      "git push --all origin",
      "git push --mirror origin",
      "git -C ../other push origin main",
      "git add . && git commit -m x && git push origin main",
    ])("blocks %s from a feature branch", (command) => {
      expect(onFeature(command)).toMatch(/main deploys to production/);
    });

    it.each(["git push", "git push origin", "git push -u origin HEAD", "git push origin HEAD"])(
      "blocks %s while on main",
      (command) => {
        expect(onMain(command)).toMatch(/main deploys to production/);
      },
    );
  });

  describe("everyday commands", () => {
    it.each([
      "git push",
      "git push -u origin HEAD",
      "git push origin task/12-thing",
      "git push --force-with-lease origin task/12-thing",
      "git push origin task/12-thing:task/12-thing",
      "git push origin feature/maintenance",
      "git pull origin main",
      "git merge origin/main",
      "git log origin/main..HEAD",
      "gh pr create --base main --title \"feat: x\" --body y",
      "gh pr view 194 --json mergeable",
      "gh pr checks 194",
      "gh api repos/ape-dips/ponghub/pulls/12",
      "pnpm test:unit",
      "",
    ])("allows %s on a feature branch", (command) => {
      expect(onFeature(command)).toBeNull();
    });

    it("allows pushing a feature branch by name while on main", () => {
      expect(onMain("git push origin task/12-thing")).toBeNull();
    });
  });

  describe("PR titles", () => {
    it.each([
      `gh pr create --title "Favicon: a paddle" --body x`,
      `gh pr create -t "feature: x"`,
      `gh pr create --title="Fix stuff"`,
      `gh pr edit 251 --title "PongHub paddle favicon (#250)"`,
      `git push -u origin HEAD && gh pr create --title "Add a page" --body "$(cat <<'EOF'\nfeat: in the body\nEOF\n)"`,
    ])("blocks a title that isn't a conventional commit: %s", (command) => {
      expect(onFeature(command)).toMatch(/isn't a conventional commit\. PR titles are conventional commits, `type\(scope\): text`/);
    });

    it.each([
      `gh pr create --title "feat(tournament): any order" --body x`,
      `gh pr create -t "fix: keep the score" --label update-visual-baselines`,
      `gh pr edit 12 --title="chore(deps): bump next"`,
      `gh pr edit 12 --body "Fix stuff"`,
      `gh pr create --fill`,
      `gh pr view 12 --json title`,
    ])("allows %s", (command) => {
      expect(onFeature(command)).toBeNull();
    });
  });

  describe("merging from the main checkout (PONGHUB_ALLOW_MERGE)", () => {
    const allowed = (command: string) => blockReason(command, "main", { mergeAllowed: true });

    it.each(["gh pr merge 194 --squash --delete-branch", "gh api -X PUT repos/ape-dips/ponghub/pulls/12/merge"])(
      "allows %s when merging is allowed",
      (command) => {
        expect(allowed(command)).toBeNull();
      },
    );

    it("still blocks pushing to main when merging is allowed", () => {
      expect(allowed("git push origin main")).toMatch(/main deploys to production/);
    });

    const root = realpathSync.native(mkdtempSync(join(tmpdir(), "guard-main-")));
    const main = join(root, "repo");
    const linked = join(root, "linked");
    const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });
    execFileSync("git", ["init", "-q", main]);
    git(main, "-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "init");
    git(main, "worktree", "add", "-q", linked);
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it("tells the main checkout from a linked worktree", () => {
      expect(isMainCheckout(main)).toBe(true);
      expect(isMainCheckout(linked)).toBe(false);
    });

    it("allows merging only in the main checkout with PONGHUB_ALLOW_MERGE=1", () => {
      expect(mergeAllowedIn(main, { PONGHUB_ALLOW_MERGE: "1" })).toBe(true);
      expect(mergeAllowedIn(linked, { PONGHUB_ALLOW_MERGE: "1" })).toBe(false);
      expect(mergeAllowedIn(main, {})).toBe(false);
      expect(mergeAllowedIn(main, { PONGHUB_ALLOW_MERGE: "true" })).toBe(false);
    });
  });
});
