// Which page routes a change can affect, so a design review shoots only those.
//
//   node scripts/design-affected-routes.mjs [base]   → "standings,insights" (base: main)
//
// Follows static, dynamic and side-effect imports ("@/…" and relative) from each
// route's page.tsx and the layouts above it. A change to the root layout's
// imports, global CSS, themes or build config affects every page.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const GLOBAL = [/^app\/globals\.css$/, /^lib\/themes\//, /^(next|postcss|tailwind)\.config\.\w+$/, /^package\.json$/];
const EXTENSIONS = ["", ".ts", ".tsx", ".js", ".mjs", ".css", "/index.ts", "/index.tsx"];
const IMPORT = /(?:import|export)\s[^"']*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;

/** client/-relative paths a file imports, resolved against what exists. */
function importsOf(file, read) {
  const source = read(file);
  if (source === null) return [];
  const found = [];
  for (const match of source.matchAll(IMPORT)) {
    const spec = match[1] ?? match[2] ?? match[3];
    let base;
    if (spec.startsWith("@/")) base = spec.slice(2);
    else if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
    else continue;
    const hit = EXTENSIONS.map((ext) => base + ext).find((candidate) => read(candidate) !== null);
    if (hit) found.push(hit);
  }
  return found;
}

function closure(entries, read) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file) || read(file) === null) continue;
    seen.add(file);
    queue.push(...importsOf(file, read));
  }
  return seen;
}

/** The page file plus every layout/template/loading file above it. */
function entriesFor(page, read) {
  const entries = [page];
  for (let dir = path.posix.dirname(page); dir.startsWith("app"); dir = path.posix.dirname(dir)) {
    if (dir === "app") break;
    for (const name of ["layout.tsx", "template.tsx", "loading.tsx"]) entries.push(`${dir}/${name}`);
  }
  return entries.filter((f) => read(f) !== null);
}

/**
 * @param {{ changed: string[]; routes: { name: string; page: string }[]; read: (file: string) => string | null }} input
 * @returns {{ all: boolean; routes: string[] }}
 */
export function affectedRoutes({ changed, routes, read }) {
  const files = changed.map((f) => f.replace(/^client\//, ""));
  const everyPage = { all: true, routes: routes.map((r) => r.name) };
  const root = closure(["app/layout.tsx", "app/template.tsx"].filter((f) => read(f) !== null), read);
  if (files.some((f) => GLOBAL.some((pattern) => pattern.test(f)) || root.has(f))) return everyPage;
  const hit = routes.filter((route) => {
    const reach = closure(entriesFor(route.page, read), read);
    return files.some((f) => reach.has(f));
  });
  return { all: false, routes: hit.map((r) => r.name) };
}

/** Files changed against `base` (committed, staged, unstaged and untracked), client/-relative. */
export function changedFiles(base = "main", cwd = process.cwd()) {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).split("\n").filter(Boolean);
  const mergeBase = git("merge-base", base, "HEAD")[0];
  return [
    ...new Set([
      ...git("diff", "--name-only", "--relative", mergeBase),
      ...git("ls-files", "--others", "--exclude-standard"),
    ]),
  ];
}

export const readClientFile = (clientDir) => (file) => {
  try {
    return readFileSync(path.join(clientDir, file), "utf8");
  } catch {
    return null;
  }
};

if (process.argv[1] && path.resolve(process.argv[1]).endsWith("design-affected-routes.mjs")) {
  const { routes, tournamentGroupsRoute, tournamentRoute } = await import("../tests/design/routes.mjs");
  const clientDir = path.resolve(path.dirname(process.argv[1]), "..");
  const all = [...routes, tournamentRoute, tournamentGroupsRoute];
  const result = affectedRoutes({ changed: changedFiles(process.argv[2], clientDir), routes: all, read: readClientFile(clientDir) });
  console.log(result.routes.join(","));
}
