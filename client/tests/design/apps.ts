// One production server per dataset for the layout checks and design shots.
// Each gets a free port and its own Redis prefix (unique per run), so runs in
// any number of worktrees never share a server or data. Clock frozen and random
// seeded, as in the visual suite, so a dataset renders the same every run.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "redis";
import { holdBuild, holdersDir } from "../../scripts/build-holders.mjs";
import { currentWorktreeEnv, LOCAL_SHARED_SECRET } from "../../scripts/worktree-env.mjs";
import { seedTournament } from "./seed-tournament";

export const DATASETS = ["office", "stress", "empty"] as const;
export type Dataset = (typeof DATASETS)[number];

const clientDir = path.resolve(__dirname, "..", "..");
const preload = `--import=${pathToFileURL(path.join(clientDir, "tests/visual/freeze-time.mjs")).href}`;
const redisUrl = () => process.env.REDIS_URL || "redis://localhost:6379";

/** Datasets picked by DESIGN_DATASETS (comma-separated), all by default. */
export function selectedDatasets(value = process.env.DESIGN_DATASETS): Dataset[] {
  if (!value) return [...DATASETS];
  const picked = value.split(",").map((s) => s.trim());
  const unknown = picked.filter((d) => !(DATASETS as readonly string[]).includes(d));
  if (unknown.length) throw new Error(`Unknown dataset(s) ${unknown.join(", ")}. Use: ${DATASETS.join(", ")}`);
  return picked as Dataset[];
}

/** Env var holding a dataset's base URL, set by startApps for the test workers. */
export const urlVar = (dataset: Dataset) => `DESIGN_URL_${dataset.toUpperCase()}`;

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });

async function waitForUp(url: string, child: ChildProcess) {
  for (let i = 0; i < 120; i += 1) {
    if (child.exitCode !== null) throw new Error(`design app exited with ${child.exitCode} before ${url} answered`);
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`design app at ${url} did not answer within 60s`);
}

// Tournaments go through the API, so they need the server. Each dataset with
// players gets a knockout and a groups + knockout one; the stress ones have 16
// players, long names included; the empty dataset has none.
const TOURNAMENTS: Partial<Record<Dataset, Parameters<typeof seedTournament>[2][]>> = {
  office: [
    { name: "Dundie Cup", participantIds: [1, 2, 3, 4, 5, 6, 7, 8], decided: 2 },
    { name: "Scranton Open", participantIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], decided: 4, groupCount: 3 },
  ],
  stress: [
    {
      name: "Wolfeschlegelsteinhausenbergerdorff Memorial Winter Open",
      participantIds: Array.from({ length: 16 }, (_, i) => i + 3),
      decided: 3,
    },
    {
      name: "Wolfeschlegelsteinhausenbergerdorff Memorial Group Stage",
      participantIds: Array.from({ length: 16 }, (_, i) => i + 3),
      decided: 6,
      groupCount: 4,
    },
  ],
};

/**
 * Builds if needed, then seeds and serves every selected dataset. Sets
 * DESIGN_URL_<DATASET> for the workers. Returns a function that stops the
 * servers and deletes their Redis keys.
 */
export async function startApps(datasets: Dataset[]) {
  if (existsSync(path.join(clientDir, ".env.local"))) process.loadEnvFile(path.join(clientDir, ".env.local"));
  const secret = process.env.PONGHUB_SHARED_SECRET || LOCAL_SHARED_SECRET;
  const release = holdBuild(holdersDir(clientDir));
  const children: ChildProcess[] = [];
  const prefixes: string[] = [];

  const stop = async () => {
    for (const child of children) child.kill();
    release();
    const redis = createClient({ url: redisUrl() });
    await redis.connect();
    for (const prefix of prefixes) {
      const keys = await redis.keys(`${prefix}*`);
      if (keys.length) await redis.del(keys);
    }
    await redis.disconnect();
  };

  try {
    // The CLI, not an import: prod-build.mjs uses import.meta, which Playwright's
    // CommonJS transform can't load. PONGHUB_BUILD_PARENT: don't wait for our own hold.
    const built = spawnSync(process.execPath, ["scripts/prod-build.mjs"], {
      cwd: clientDir,
      env: { ...process.env, PONGHUB_BUILD_PARENT: String(process.pid) },
      // Log to stderr, so reporters that write to stdout (json) stay parseable.
      stdio: ["ignore", 2, 2],
    });
    if (built.status !== 0) throw new Error("production build failed (scripts/prod-build.mjs)");
    const next = createRequire(__filename).resolve("next/dist/bin/next");
    await Promise.all(
      datasets.map(async (dataset) => {
        const prefix = `${currentWorktreeEnv().keyPrefix}design-${process.pid}-${dataset}:`;
        prefixes.push(prefix);
        const env = {
          ...process.env,
          PONGHUB_SHARED_SECRET: secret,
          PONGHUB_KEY_PREFIX: prefix,
          TZ: "UTC",
          NEXT_TELEMETRY_DISABLED: "1",
        };
        const seeded = spawnSync(process.execPath, [preload, "scripts/seed-local-redis.mjs", "--dataset", dataset], {
          cwd: clientDir,
          env,
          encoding: "utf8",
        });
        if (seeded.status !== 0) throw new Error(`seeding ${dataset} failed:\n${seeded.stderr}`);

        const port = await freePort();
        const url = `http://127.0.0.1:${port}`;
        const child = spawn(process.execPath, [preload, next, "start", "--port", String(port)], {
          cwd: clientDir,
          env,
          stdio: ["ignore", "ignore", "inherit"],
        });
        children.push(child);
        await waitForUp(url, child);

        for (const tournament of TOURNAMENTS[dataset] ?? []) await seedTournament(url, secret, tournament);
        process.env[urlVar(dataset)] = url;
      }),
    );
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}
