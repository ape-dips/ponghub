// Global teardown of the design shots: turns the per-shot JSON into
//   summary.md   what the designer agent reads first: per page, which images
//                exist and what the measurements flag, so it opens the right ones
//   index.html   every image side by side, for a human (and before/after)
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Count, Finding, Inspection } from "./inspect";
import { shotsDir, shotsRoot } from "./output";

type Shot = Inspection & { dataset: string; page: string; project: string; url: string; files: string[]; tilesOmitted: number };

const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
      )
    : [];

/** "small-target ×1096 (6 kinds)": a kind is one selector, so 300 identical rows count once. */
const tally = (findings: Finding[]) => {
  const map = new Map<string, { n: number; kinds: Set<string> }>();
  for (const f of findings) {
    const entry = map.get(f.check) ?? { n: 0, kinds: new Set<string>() };
    entry.n++;
    entry.kinds.add(f.selector);
    map.set(f.check, entry);
  }
  return [...map].map(([check, { n, kinds }]) => `${check} ×${n}${kinds.size < n ? ` (${kinds.size} kinds)` : ""}`).join(", ");
};
const offGrid = (spacing: Count[]) =>
  spacing.filter((s) => parseFloat(s.value) % 4 !== 0).map((s) => `${s.value} ×${s.count}`);

function summary(shots: Shot[], dir: string) {
  const lines = [
    "# Design shots",
    "",
    `${shots.length} shots in \`${path.relative(process.cwd(), dir)}\`. Images are \`<dataset>/<page>/<viewport>-<theme>[-N].png\`; each has a \`.json\` with every finding and the full metrics.`,
    "Violations fail `pnpm test:layout`. Advisories and metrics are for judgment: docs/design-principles.md says what to do with them.",
    "",
  ];
  const byPage = new Map<string, Shot[]>();
  for (const shot of shots) byPage.set(`${shot.dataset}/${shot.page}`, [...(byPage.get(`${shot.dataset}/${shot.page}`) ?? []), shot]);

  for (const [key, group] of [...byPage].sort()) {
    lines.push(`## ${key}`, "", "| Shot | Images | Violations | Advisories |", "|---|---|---|---|");
    for (const s of group.sort((a, b) => a.viewport.width - b.viewport.width || a.project.localeCompare(b.project))) {
      const images = s.files.map((f) => `\`${f}\``).join(" ") + (s.tilesOmitted > 0 ? ` (+${s.tilesOmitted} screens not shot)` : "");
      lines.push(`| ${s.project} (${s.viewport.width}px) | ${images} | ${tally(s.violations) || "none"} | ${tally(s.advisories) || "none"} |`);
    }
    const violations = new Map<string, Finding>();
    for (const s of group) for (const v of s.violations) violations.set(`${v.check}|${v.selector}`, { ...v, detail: `${s.project}: ${v.detail}` });
    if (violations.size) {
      lines.push("", "Violations:");
      for (const v of violations.values()) lines.push(`- **${v.check}** \`${v.selector}\` "${v.text.slice(0, 50)}": ${v.detail}`);
    }
    const advisories = new Map<string, Finding & { projects: string[] }>();
    for (const s of group)
      for (const a of s.advisories) {
        const k = `${a.check}|${a.selector}`;
        const entry = advisories.get(k) ?? { ...a, projects: [] };
        entry.projects.push(s.project.split("-").slice(0, -1).join("-"));
        advisories.set(k, entry);
      }
    if (advisories.size) {
      lines.push("", "Advisories (first 12, see the .json for all):");
      for (const a of [...advisories.values()].slice(0, 12))
        lines.push(`- ${a.check} \`${a.selector}\` "${a.text.slice(0, 40)}": ${a.detail} (${[...new Set(a.projects)].join(", ")})`);
    }
    const widest = group.reduce((a, b) => (b.viewport.width > a.viewport.width ? b : a));
    const m = widest.metrics;
    lines.push(
      "",
      `Metrics at ${widest.viewport.width}px${m.rootFontSize === 16 ? "" : ` (sizes at a 16px root; this page's root is ${m.rootFontSize}px)`}: ${m.type.length} text styles, ${m.colors.length} text colours, ${m.backgrounds.length} backgrounds, radii ${m.radii.map((r) => r.value).join(" ") || "none"}.`,
      `- Text styles: ${m.type.slice(0, 10).map((t) => `${t.value} ×${t.count}`).join("; ")}`,
      `- Spacing off the 4px grid: ${offGrid(m.spacing).join(", ") || "none"}`,
      `- Icons: ${m.icons.filter((i) => i.detail.includes("no accessible name") && i.detail.includes("no tooltip")).length} of ${m.icons.length} have neither an accessible name nor a tooltip`,
      "",
    );
  }
  return lines.join("\n");
}

function html(shots: Shot[], dir: string) {
  const before = path.join(shotsRoot(), "before");
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const rel = (file: string) => path.relative(dir, file).split(path.sep).join("/");
  const sections: string[] = [];
  const pagesSeen = [...new Set(shots.map((s) => `${s.dataset}/${s.page}`))].sort();
  for (const key of pagesSeen) {
    const [dataset, page] = key.split("/");
    const group = shots.filter((s) => s.dataset === dataset && s.page === page).sort((a, b) => a.viewport.width - b.viewport.width);
    const figures = group.flatMap((s) =>
      s.files.map(
        (f) =>
          `<figure><img loading="lazy" src="${esc(`${dataset}/${page}/${f}`)}"><figcaption>${esc(f)} · ${s.violations.length} violations · ${s.advisories.length} advisories</figcaption></figure>`,
      ),
    );
    const beforeDir = path.join(before, page);
    const befores = dataset === "office" && existsSync(beforeDir) ? readdirSync(beforeDir).filter((f) => f.endsWith(".png")) : [];
    const beforeFigures = befores.map(
      (f) => `<figure class="before"><img loading="lazy" src="${esc(rel(path.join(beforeDir, f)))}"><figcaption>before: ${esc(f)} (visual baseline on the base branch, full page)</figcaption></figure>`,
    );
    sections.push(`<section><h2>${esc(key)}</h2><div class="row">${[...beforeFigures, ...figures].join("")}</div></section>`);
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Design shots</title>
<style>body{font:14px system-ui;margin:24px;background:#111;color:#ddd}h2{font-size:16px;margin:32px 0 8px}
.row{display:flex;gap:16px;overflow-x:auto;align-items:flex-start}figure{margin:0;flex:none}
img{max-height:640px;border:1px solid #333;display:block}figcaption{font-size:12px;color:#999;margin-top:4px}
.before img{border-color:#a60}</style>
<h1>Design shots</h1><p>${shots.length} shots. Measurements per shot are in the .json next to each image; summary.md has the digest.</p>
${sections.join("\n")}</html>`;
}

export default async function writeIndex() {
  const dir = shotsDir();
  const shots = walk(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(f, "utf8")) as Shot);
  if (!shots.length) return;
  writeFileSync(path.join(dir, "summary.md"), summary(shots, dir));
  writeFileSync(path.join(dir, "index.html"), html(shots, dir));
}
