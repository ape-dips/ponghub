// ponghub/ui-copy: lints user-visible strings against docs/design-rubric.md.
// Checks JSX text, copy attributes (aria-label, title, placeholder, ...),
// toast messages and copy-like object properties (title, label, description).

const COPY_ATTRIBUTES = new Set([
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-valuetext",
  "alt",
  "title",
  "placeholder",
  "label",
  "description",
]);
const COPY_PROPERTIES = new Set(["title", "label", "description", "message", "placeholder"]);
const TOAST_METHODS = new Set(["success", "error", "info", "warning", "message", "loading"]);

// Emoji are checked in every string, not only copy positions: they end up on
// screen through props like `icon: "🏆"` that the copy checks don't follow.
// Emoji-style characters only: text arrows like "↕" and "→" are fine.
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/u;
const EMOJI_MESSAGE = "No emoji in UI copy. Use a lucide-react icon if a visual is needed.";

const NORWEGIAN = "UI copy is English. Norwegian belongs in chat, not in the app.";
// A set of players with its own Leaderboard is a league (#323). Tournament files
// ({ tournament: true }) may say "group": a tournament's groups stage.
const GROUP = 'Use "league", not "group". Only a tournament has groups.';

// [pattern, message]. Messages say what to write instead; see the rubric for why.
export const RULES = [
  [/[A-Za-z0-9)]!(?=\s|$|["'])/, "No exclamation marks in UI copy. State the fact calmly."],
  [/\.\.\./, 'Use the ellipsis character "…", not three dots.'],
  [/[æøåÆØÅ]/, NORWEGIAN],
  [/\b(oops|whoops|uh[- ]oh|yay|woo-?hoo|hooray)\b/i, 'No cutesy interjections ("Oops"). Say what happened.'],
  [/\bsomething went wrong\b/i, 'Say what failed: "Could not record match", not "Something went wrong".'],
  [/^\s*failed to\b/i, 'Errors start with "Could not": "Could not delete match", not "Failed to delete match".'],
  [/\bplease\b/i, 'Drop "please". Use a plain imperative: "Enter a name".'],
  [/\bsorry\b/i, "Don't apologise in UI copy. Say what failed and what to do."],
  [/\bsuccessfully\b/i, 'Drop "successfully": "Match removed", not "Match successfully removed".'],
  [
    /\b(seamless(ly)?|effortless(ly)?|unleash|supercharge|elevate|game[- ]changer|delightful|magic(al)?|awesome|amazing|blazing(ly)?|deep[- ]dive|unlock(s|ed)?)\b/i,
    "No marketing tone. Describe what the thing does.",
  ],
  [/\b(let's|let us|hang tight|you're all set|welcome to)\b/i, "No chatty filler. Keep copy short and factual."],
  [/\bPonghub\b|\bPong Hub\b|\bpongHub\b/, 'The product name is "PongHub".'],
  [/\s[—–-]\s*PongHub\s*$/, 'Page titles use "<Page> | PongHub".'],
  [/\bstandings\b/i, 'Use "Leaderboard", not "Standings".'],
  [/\bMMR\b/, 'Use "ELO" (the number) or "rating", not "MMR".'],
  [/\b(Elo|elo)\b/, 'Write "ELO" in capitals.'],
  [/\bmatch-?ups?\b/i, 'Use "head-to-head", not "matchup".'],
  [/\bhead to head\b/i, 'Hyphenate "head-to-head".'],
  [/\b(log ?in|log ?out|logged (in|out)|login|logout)\b/i, 'Use "Sign in" / "Sign out".'],
  [/\b(provisional|calibrat\w*)\b/i, 'Use "placement" for new players hidden from the Leaderboard.'],
  [/\bgroups?\b/i, GROUP],
  [/\bgames?\b/i, 'Use "match", not "game".'],
  [/\blog(s|ged|ging)?\b(?!\s?(in|out)\b)/i, 'Matches are "recorded", not "logged".'],
];

function report(context, node, message, text) {
  context.report({ node, message: `${message} (docs/design-rubric.md) Found: "${text.trim().slice(0, 60)}"` });
}

function checkEmoji(context, node, text) {
  if (typeof text === "string" && EMOJI.test(text)) report(context, node, EMOJI_MESSAGE, text);
}

function check(context, node, text) {
  if (typeof text !== "string" || !/[\p{L}!]/u.test(text)) return;
  // { norwegian: true }: the TV display, the one Norwegian screen (rubric §4.1).
  const norwegian = context.options[0]?.norwegian === true;
  // { tournament: true }: tournament screens, where groups are part of the format.
  const tournament = context.options[0]?.tournament === true;
  for (const [pattern, message] of RULES) {
    if (norwegian && message === NORWEGIAN) continue;
    if (tournament && message === GROUP) continue;
    if (pattern.test(text)) report(context, node, message, text);
  }
}

function checkExpression(context, node) {
  if (!node) return;
  if (node.type === "Literal") check(context, node, node.value);
  else if (node.type === "TemplateLiteral") node.quasis.forEach((q) => check(context, q, q.value.cooked));
  else if (node.type === "ConditionalExpression") {
    checkExpression(context, node.consequent);
    checkExpression(context, node.alternate);
  } else if (node.type === "LogicalExpression") {
    checkExpression(context, node.left);
    checkExpression(context, node.right);
  }
}

function propertyName(node) {
  if (node.key?.type === "Identifier") return node.key.name;
  if (node.key?.type === "Literal") return String(node.key.value);
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
const uiCopy = {
  meta: {
    type: "suggestion",
    docs: { description: "User-visible copy follows docs/design-rubric.md" },
    schema: [
      { type: "object", properties: { norwegian: { type: "boolean" }, tournament: { type: "boolean" } }, additionalProperties: false },
    ],
  },
  create(context) {
    return {
      JSXText(node) {
        checkEmoji(context, node, node.value);
        check(context, node, node.value);
      },
      Literal(node) {
        checkEmoji(context, node, node.value);
      },
      TemplateElement(node) {
        checkEmoji(context, node, node.value.cooked);
      },
      // Thrown messages in UI code end up in toasts via error.message.
      NewExpression(node) {
        if (node.callee.type === "Identifier" && node.callee.name === "Error") checkExpression(context, node.arguments[0]);
      },
      JSXAttribute(node) {
        const name = typeof node.name.name === "string" ? node.name.name : null;
        if (!name || !COPY_ATTRIBUTES.has(name) || !node.value) return;
        if (node.value.type === "Literal") check(context, node.value, node.value.value);
        else if (node.value.type === "JSXExpressionContainer") checkExpression(context, node.value.expression);
      },
      JSXExpressionContainer(node) {
        if (node.parent?.type === "JSXElement" || node.parent?.type === "JSXFragment") {
          checkExpression(context, node.expression);
        }
      },
      Property(node) {
        if (COPY_PROPERTIES.has(propertyName(node))) checkExpression(context, node.value);
      },
      CallExpression(node) {
        const callee = node.callee;
        const isToast =
          (callee.type === "Identifier" && callee.name === "toast") ||
          (callee.type === "MemberExpression" &&
            callee.object.type === "Identifier" &&
            callee.object.name === "toast" &&
            callee.property.type === "Identifier" &&
            TOAST_METHODS.has(callee.property.name));
        if (isToast) checkExpression(context, node.arguments[0]);
      },
    };
  },
};

const plugin = { rules: { "ui-copy": uiCopy } };
export default plugin;
