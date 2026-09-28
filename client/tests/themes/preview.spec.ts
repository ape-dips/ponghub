import { writeFileSync } from "node:fs";
import { test, type Page } from "@playwright/test";
import { themes, themeToCss, type ThemeName } from "@/lib/themes";

const OUTPUT_DIR = "test-results/theme-previews";

const pages = [
  { name: "standings", path: "/" },
  { name: "insights", path: "/players/insights?player=3" },
  { name: "matchup", path: "/matchup?a=2&b=3" },
  { name: "report", path: "/match/report" },
  { name: "history", path: "/history" },
] as const;

/** Swaps the server-rendered theme for another one, without a rebuild. */
async function applyTheme(page: Page, name: ThemeName) {
  await page.evaluate((css) => {
    const style = document.getElementById("theme-tokens");
    if (!style) throw new Error("#theme-tokens style tag not found");
    style.textContent = css;
  }, themeToCss(themes[name]));
}

for (const { name: pageName, path } of pages) {
  test(`theme previews: ${pageName}`, async ({ page }) => {
    await page.goto(path, { waitUntil: "networkidle" });
    // Hide the Next.js dev-tools badge so it doesn't end up in the shots
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    for (const themeName of Object.keys(themes) as ThemeName[]) {
      await applyTheme(page, themeName);
      // Let transition-colors finish so the shot isn't mid-fade
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${OUTPUT_DIR}/${themeName}-${pageName}.png` });
    }
  });
}

test.afterAll(() => {
  const rows = pages
    .map(({ name: pageName }) => {
      const cells = (Object.keys(themes) as ThemeName[])
        .map((t) => `<figure><img src="${t}-${pageName}.png" loading="lazy"><figcaption>${themes[t].label}</figcaption></figure>`)
        .join("");
      return `<h2>${pageName}</h2><div class="row">${cells}</div>`;
    })
    .join("");
  writeFileSync(
    `${OUTPUT_DIR}/index.html`,
    `<!doctype html><meta charset="utf-8"><title>PongHub theme previews</title>
<style>body{font-family:system-ui;margin:24px;background:#eee}.row{display:grid;grid-template-columns:repeat(${Object.keys(themes).length},1fr);gap:12px}
img{width:100%;border:1px solid #999;cursor:zoom-in}figure{margin:0}figcaption{font-weight:600;padding:4px 0}</style>
<h1>PongHub theme previews</h1>${rows}
<script>document.querySelectorAll("img").forEach(i=>i.onclick=()=>open(i.src))</script>`,
  );
});
