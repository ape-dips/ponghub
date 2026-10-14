// Starts or stops the local Redis container with Podman or Docker, whichever
// is installed. The image comes from docker-compose.redis.yml, the one place
// the Redis version is pinned (Dependabot bumps it there; CI uses it too).
//
//   node scripts/local-redis.mjs up | down
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CONTAINER = "ponghub-redis";
const composeFile = fileURLToPath(new URL("../../docker-compose.redis.yml", import.meta.url));
const image = readFileSync(composeFile, "utf8").match(/^\s*image:\s*(\S+)/m)?.[1];
if (!image) {
  console.error(`No "image:" line found in ${composeFile}`);
  process.exit(1);
}

const runtime = ["podman", "docker"].find(
  (cmd) => spawnSync(cmd, ["--version"], { stdio: "ignore" }).status === 0,
);
if (!runtime) {
  console.error("Neither podman nor docker is installed.");
  process.exit(1);
}

const run = (...args) => spawnSync(runtime, args, { stdio: "inherit" }).status === 0;
const exists = () =>
  execFileSync(runtime, ["ps", "-a", "--filter", `name=^${CONTAINER}$`, "--format", "{{.Image}}"])
    .toString()
    .trim();

const command = process.argv[2];
if (command === "up") {
  const current = exists();
  if (current && current !== image && !current.endsWith(`/${image}`)) {
    // Pinned version changed since the container was created.
    console.log(`Replacing ${CONTAINER} (${current}) with ${image}`);
    run("rm", "-f", CONTAINER);
  }
  const ok = exists()
    ? run("start", CONTAINER)
    : run(
        "run", "-d", "--name", CONTAINER, "-p", "6379:6379", "--tmpfs", "/data",
        image, "redis-server", "--appendonly", "yes",
      );
  if (!ok) {
    console.error("Could not start Redis. Is something else already listening on port 6379?");
    process.exit(1);
  }
  console.log(`Redis (${image}) running on localhost:6379 via ${runtime}`);
} else if (command === "down") {
  run("rm", "-f", CONTAINER);
} else {
  console.error("Usage: node scripts/local-redis.mjs up | down");
  process.exit(1);
}
