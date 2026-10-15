// Guards version couplings that CI can't otherwise see. A Dependabot PR that
// bumps one side of a pair builds and passes tests fine, then bites later.
// Failure messages say how to fix, since an agent is usually the one reading.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
  engines: { node: string };
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};
const deps = { ...pkg.dependencies, ...pkg.devDependencies };
const major = (range: string) => Number(range.match(/\d+/)?.[0]);

describe("toolchain consistency", () => {
  it("@types/node matches the Node runtime major", () => {
    expect(
      major(deps["@types/node"]),
      `@types/node is ${deps["@types/node"]} but the app runs on Node ${pkg.engines.node} ` +
        `(engines.node, also the Vercel runtime). Newer types let code call APIs that don't ` +
        `exist in production. Upgrade engines.node and the Vercel Node version first, or ` +
        `keep @types/node on the runtime's major.`,
    ).toBe(major(pkg.engines.node));
  });

  // Same major.minor, not the exact version: a patch-level gap is harmless,
  // and Dependabot security updates bump next alone (this was blocking #119).
  it("eslint-config-next is on the same minor as next", () => {
    const minor = (range: string) => range.match(/\d+\.\d+/)?.[0];
    expect(
      minor(deps["eslint-config-next"]),
      "eslint-config-next is released in lockstep with next; keep both on the same major.minor.",
    ).toBe(minor(deps.next));
  });

  it("react, react-dom and their types agree", () => {
    expect(deps["react-dom"], "react and react-dom must be the same version.").toBe(deps.react);
    for (const types of ["@types/react", "@types/react-dom"]) {
      expect(major(deps[types]), `${types} must be on the same major as react.`).toBe(
        major(deps.react),
      );
    }
  });

  it("@vitest/coverage-v8 is installed at exactly vitest's version", () => {
    const installed = (name: string) =>
      (JSON.parse(readFileSync(path.join(root, "node_modules", name, "package.json"), "utf8")) as {
        version: string;
      }).version;
    expect(
      installed("@vitest/coverage-v8"),
      "@vitest/coverage-v8 must match vitest exactly or `pnpm test:coverage` breaks. " +
        "Bump both together (Dependabot groups them as `vitest`).",
    ).toBe(installed("vitest"));
  });

  it("pins the Redis image only in docker-compose.redis.yml", () => {
    const compose = readFileSync(path.join(root, "../docker-compose.redis.yml"), "utf8");
    expect(compose).toMatch(/^\s*image:\s*redis:\S+/m);

    const elsewhere = {
      "client/package.json scripts": JSON.stringify(pkg.scripts),
      ".github/workflows/ci.yml": readFileSync(
        path.join(root, "../.github/workflows/ci.yml"),
        "utf8",
      ),
    };
    for (const [file, text] of Object.entries(elsewhere)) {
      expect(
        text,
        `${file} hard-codes a Redis image. Read it from docker-compose.redis.yml instead ` +
          `(see scripts/local-redis.mjs and the "Start Redis" CI step) so Dependabot's ` +
          `bump applies everywhere.`,
      ).not.toMatch(/redis:\d/);
    }
  });
});
