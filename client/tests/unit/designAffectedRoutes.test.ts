import { describe, expect, it } from "vitest";
import { affectedRoutes } from "../../scripts/design-affected-routes.mjs";

const routes = [
  { name: "standings", path: "/", page: "app/page.tsx" },
  { name: "players", path: "/players", page: "app/players/page.tsx" },
  { name: "insights", path: "/players/insights?player=3", page: "app/players/insights/page.tsx" },
  { name: "stats", path: "/stats", page: "app/stats/page.tsx" },
];

const files: Record<string, string> = {
  "app/layout.tsx": `import "./globals.css";\nimport { Header } from "@/components/Header";`,
  "app/globals.css": "",
  "components/Header.tsx": `import { cn } from "@/lib/utils";`,
  "lib/utils.ts": "",
  "app/page.tsx": `import { Leaderboard } from "@/components/Leaderboard";`,
  "components/Leaderboard.tsx": `import { RankCell } from "./leaderboard/RankCell";\nimport type { Player } from "@/lib/types";`,
  "components/leaderboard/RankCell.tsx": `export const RankCell = () => null;`,
  "lib/types.ts": "",
  "app/players/layout.tsx": `import { PlayersTabs } from "@/components/players";`,
  "components/players/index.ts": `export * from "./PlayersTabs";`,
  "components/players/PlayersTabs.tsx": "",
  "app/players/page.tsx": `import { Roster } from "@/components/Roster";`,
  "components/Roster.tsx": `const Lazy = dynamic(() => import("@/components/RosterChart"));`,
  "components/RosterChart.tsx": "",
  "app/players/insights/page.tsx": `import { Insights } from "@/components/Insights";`,
  "components/Insights.tsx": `import { RankCell } from "@/components/leaderboard/RankCell";`,
  "app/stats/page.tsx": `import { HallOfFame } from "@/components/HallOfFame";`,
  "components/HallOfFame.tsx": "",
};
const read = (file: string) => files[file] ?? null;
const run = (changed: string[]) => affectedRoutes({ changed, routes, read });

describe("affectedRoutes", () => {
  it("maps a component to every page that imports it, directly or through other files", () => {
    expect(run(["components/leaderboard/RankCell.tsx"])).toEqual({ all: false, routes: ["standings", "insights"] });
  });

  it("follows dynamic imports and index files", () => {
    expect(run(["components/RosterChart.tsx"]).routes).toEqual(["players"]);
  });

  it("counts a nested layout for every page under it", () => {
    expect(run(["components/players/PlayersTabs.tsx"]).routes).toEqual(["players", "insights"]);
  });

  it("treats the root layout, global CSS, themes and config as every page", () => {
    for (const file of ["components/Header.tsx", "app/globals.css", "lib/themes/neon.ts", "next.config.ts", "postcss.config.mjs"]) {
      expect(run([file]), file).toEqual({ all: true, routes: ["standings", "players", "insights", "stats"] });
    }
  });

  it("ignores files no page renders: tests, scripts, docs, server-only API code", () => {
    expect(run(["tests/e2e/foo.spec.ts", "scripts/dev.mjs", "docs/x.md", "app/backend/players/route.ts"])).toEqual({ all: false, routes: [] });
  });

  it("accepts the client/ prefix git diff prints from the repo root", () => {
    expect(run(["client/components/HallOfFame.tsx"]).routes).toEqual(["stats"]);
  });
});
