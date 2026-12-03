// `pnpm design:shots`: screenshots and layout measurements for the designer
// agent (playwright.design.config.ts), then design-shots/<label>/summary.md and
// index.html. Any OS. Options (all optional):
//
//   --routes affected|all|<a,b>   pages to shoot; affected = what the diff against --base touches (default all)
//   --viewports all|<phone-sm,phone,tablet,laptop,wide>   (default all)
//   --themes all|<isak,neon,coffee>                        (default the site theme)
//   --datasets all|<office,stress,empty>                   (default all)
//   --states all|none|<sign-in-dialog,nav-drawer,match-form-error>   (default all)
//   --label <name>      output folder under design-shots/ (default current)
//   --base <ref>        branch to diff against for --routes affected and --before (default main)
//   --before            copy the base branch's visual baselines into design-shots/before/ for a before/after view
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { routes, tournamentGroupsRoute, tournamentRoute } from "../tests/design/routes.mjs";
import { affectedRoutes, changedFiles, readClientFile } from "./design-affected-routes.mjs";
import { keepAwake } from "./keep-awake.mjs";

keepAwake();

const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const label = option("label", "current");
const base = option("base", "main");
const allRoutes = [...routes, tournamentRoute, tournamentGroupsRoute];

let routeList = option("routes", "all");
if (routeList === "affected") {
  const result = affectedRoutes({ changed: changedFiles(base, clientDir), routes: allRoutes, read: readClientFile(clientDir) });
  if (!result.routes.length) {
    console.log(`No page route is affected by changes against ${base}. Nothing to shoot.`);
    process.exit(0);
  }
  console.log(`Affected by changes against ${base}: ${result.all ? "every page (a global file changed)" : result.routes.join(", ")}`);
  routeList = result.routes.join(",");
}

if (args.includes("--before")) {
  // The visual baselines are the base branch's look: office data, 1280px and Pixel 7, every theme, Linux fonts.
  const shots = "tests/visual/__screenshots__";
  const listed = execFileSync("git", ["ls-tree", "-r", "--name-only", base, "--", shots], { cwd: clientDir, encoding: "utf8" });
  const wanted = routeList === "all" ? null : new Set(routeList.split(","));
  rmSync(path.join(clientDir, "design-shots", "before"), { recursive: true, force: true });
  for (const file of listed.split("\n").filter(Boolean)) {
    const [, project, name] = file.match(/__screenshots__\/([^/]+)\/([^/]+)\.png$/) ?? [];
    if (!project || (wanted && !wanted.has(name))) continue;
    const [viewport, theme] = project.split("-");
    const out = path.join(clientDir, "design-shots", "before", name, `${viewport === "desktop" ? "laptop" : "phone"}-${theme}.png`);
    mkdirSync(path.dirname(out), { recursive: true });
    // ls-tree lists paths relative to client/; "<rev>:./<path>" resolves them the same way.
    writeFileSync(out, execFileSync("git", ["show", `${base}:./${file}`], { cwd: clientDir, maxBuffer: 64 * 1024 * 1024 }));
  }
}

rmSync(path.join(clientDir, "design-shots", label), { recursive: true, force: true });
const env = {
  ...process.env,
  DESIGN_LABEL: label,
  DESIGN_ROUTES: routeList,
  DESIGN_VIEWPORTS: option("viewports", "all") === "all" ? "" : option("viewports"),
  DESIGN_THEMES: option("themes", ""),
  DESIGN_DATASETS: option("datasets", "all") === "all" ? "" : option("datasets"),
  DESIGN_STATES: option("states", "all"),
};
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const child = spawn(process.execPath, [cli, "test", "-c", "playwright.design.config.ts"], { cwd: clientDir, env, stdio: "inherit" });
child.on("exit", (code) => {
  const dir = path.join("design-shots", label);
  console.log(`\nDesign shots: ${dir}/summary.md (read first) and ${dir}/index.html`);
  process.exit(code ?? 1);
});
