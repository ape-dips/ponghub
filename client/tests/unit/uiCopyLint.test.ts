import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import ponghub from "@/eslint-rules/ui-copy.mjs";

// The rule alone over espree's JSX parser: loading the full Next config takes
// ~18s, too slow for the agent hooks. eslint.config.mjs decides which files it
// covers (app/ and components/, minus components/ui). Rules: docs/design-rubric.md.

const linter = new Linter();
const config = [
  {
    files: ["**/*.jsx"],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { ponghub },
    rules: { "ponghub/ui-copy": "error" as const },
  },
];

type CopyOptions = { norwegian?: boolean; tournament?: boolean };

function copyErrors(source: string, options?: CopyOptions): string[] {
  const configured = options ? [{ ...config[0], rules: { "ponghub/ui-copy": ["error", options] as ["error", CopyOptions] } }] : config;
  return linter.verify(source, configured, "Example.jsx").map((m) => {
    if (m.fatal) throw new Error(m.message);
    return m.message.replace(/ \(docs\/design-rubric\.md\).*$/, "");
  });
}

const component = (jsx: string) => `export function Example() {\n  return ${jsx};\n}\n`;

const EMOJI = "No emoji in UI copy. Use a lucide-react icon if a visual is needed.";
const EXCLAMATION = "No exclamation marks in UI copy. State the fact calmly.";
const ELLIPSIS = 'Use the ellipsis character "…", not three dots.';
const MARKETING = "No marketing tone. Describe what the thing does.";
const SIGN_IN = 'Use "Sign in" / "Sign out".';
const GROUP = 'Use "league", not "group". Only a tournament has groups.';

describe("ponghub/ui-copy", () => {
  it("accepts calm, factual copy", () => {
    const source = component(
      `<section aria-label="Match history"><h2>No matches recorded yet</h2><p>Sign in to record matches.</p><button title="Record a match">Saving…</button></section>`,
    );
    expect(copyErrors(source)).toEqual([]);
  });

  it("accepts league as the term for a set of players with its own Leaderboard (#323)", () => {
    expect(copyErrors(component(`<p>Only league admins can do that. Switch league.</p>`))).toEqual([]);
  });

  it("allows tournament groups in tournament files only", () => {
    const source = component(`<p>Advance per group. Groups + knockout.</p>`);
    expect(copyErrors(source, { tournament: true })).toEqual([]);
    expect(copyErrors(source)).toEqual([GROUP]);
  });

  it.each([
    ["<p>Match recorded! 🎉</p>", [EMOJI, EXCLAMATION]],
    ["<p>Oops, that failed</p>", ['No cutesy interjections ("Oops"). Say what happened.']],
    ["<p>Something went wrong</p>", ['Say what failed: "Could not record match", not "Something went wrong".']],
    ["<p>Please enter a name</p>", ['Drop "please". Use a plain imperative: "Enter a name".']],
    ["<p>Sorry, no players</p>", ["Don't apologise in UI copy. Say what failed and what to do."]],
    ["<p>Match successfully removed</p>", ['Drop "successfully": "Match removed", not "Match successfully removed".']],
    ["<p>A seamless way to track results</p>", [MARKETING]],
    ["<p>Deep dive into ELO trends</p>", [MARKETING]],
    ["<p>Record matches to unlock this chart</p>", [MARKETING]],
    ["<p>Let's record a match</p>", ["No chatty filler. Keep copy short and factual."]],
    ["<p>Saving...</p>", [ELLIPSIS]],
    ["<p>Lagre kamp på nytt</p>", ["UI copy is English. Norwegian belongs in chat, not in the app."]],
    ["<p>Ponghub</p>", ['The product name is "PongHub".']],
    ["<p>Hall of Fame — PongHub</p>", ['Page titles use "<Page> | PongHub".']],
    ["<p>Standings</p>", ['Use "Leaderboard", not "Standings".']],
    ["<p>Your MMR</p>", ['Use "ELO" (the number) or "rating", not "MMR".']],
    ["<p>Elo history</p>", ['Write "ELO" in capitals.']],
    ["<p>Most played matchup</p>", ['Use "head-to-head", not "matchup".']],
    ["<p>Head to head</p>", ['Hyphenate "head-to-head".']],
    ["<p>Login failed</p>", [SIGN_IN]],
    ["<p>Log in to continue</p>", [SIGN_IN]],
    ["<p>Provisional rating</p>", ['Use "placement" for new players hidden from the Leaderboard.']],
    ["<p>Switch group</p>", [GROUP]],
    ["<p>From your group's admin</p>", [GROUP]],
    ["<p>Groups</p>", [GROUP]],
    ["<p>Games played</p>", ['Use "match", not "game".']],
    ["<p>Matches logged</p>", ['Matches are "recorded", not "logged".']],
  ])("flags %s", (jsx, expected) => {
    expect(copyErrors(component(jsx))).toEqual(expected);
  });

  it("checks copy attributes but not other attributes", () => {
    const source = component(
      `<input aria-label="Please pick a player" placeholder="Search..." data-state="Oops" className="please" />`,
    );
    expect(copyErrors(source)).toEqual(['Drop "please". Use a plain imperative: "Enter a name".', ELLIPSIS]);
  });

  it("checks both branches of conditional copy", () => {
    const source = component(`<p>{busy ? "Saving..." : "Saved!"}</p>`).replace("Example()", "Example({ busy })");
    expect(copyErrors(source)).toEqual([ELLIPSIS, EXCLAMATION]);
  });

  it("checks toast messages and copy-like object properties", () => {
    const source = [
      `import { toast } from "sonner";`,
      `export const metadata = { title: "Players | Ponghub" };`,
      `export function save() { toast.success("Match saved successfully!"); }`,
    ].join("\n");
    expect(copyErrors(source)).toEqual([
      'The product name is "PongHub".',
      EXCLAMATION,
      'Drop "successfully": "Match removed", not "Match successfully removed".',
    ]);
  });

  it("allows Norwegian with { norwegian: true } (the TV display), and still checks the rest", () => {
    expect(copyErrors(component("<p>Gruppekampene spilles i valgfri rekkefølge</p>"), { norwegian: true })).toEqual([]);
    expect(copyErrors(component("<p>Står over!</p>"), { norwegian: true })).toEqual([EXCLAMATION]);
  });

  it("checks error messages, since they reach toasts via error.message", () => {
    const source = `export function save(message) { throw new Error(message || "Failed to delete match"); }`;
    expect(copyErrors(source)).toEqual([
      'Errors start with "Could not": "Could not delete match", not "Failed to delete match".',
    ]);
  });

  it("flags emoji in any string, and allows text arrows", () => {
    const source = [
      `const cards = [{ icon: "🏆" }, { icon: "⚡️" }];`,
      `export const Example = () => <p>{cards.length} ↕ View →</p>;`,
    ].join("\n");
    expect(copyErrors(source)).toEqual([EMOJI, EMOJI]);
  });

  it("ignores code that is not copy", () => {
    const source = [
      `const API = "/backend/matchup?please=1";`,
      `export function Example() {`,
      `  if (!API) console.error("Oops! Failed to load");`,
      `  return <div className="text-muted-foreground" data-testid="login-button">{API}</div>;`,
      `}`,
    ].join("\n");
    expect(copyErrors(source)).toEqual([]);
  });
});
