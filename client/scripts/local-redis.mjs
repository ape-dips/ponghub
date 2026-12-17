// Starts or stops the local Redis and Postgres containers with Podman or Docker,
// whichever is installed. The images come from docker-compose.redis.yml, the one
// place their versions are pinned (Dependabot bumps them there; CI uses it too).
// Postgres holds the accounts (#351), one database per worktree (worktree-env.mjs).
//
//   node scripts/local-redis.mjs up | down
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const composeFile = fileURLToPath(new URL("../../docker-compose.redis.yml", import.meta.url));
const compose = readFileSync(composeFile, "utf8").replaceAll("\r", "");
const imageOf = (service) => {
  const image = compose.match(new RegExp(`^  ${service}:\\n(?:    .*\\n)*?    image:\\s*(\\S+)`, "m"))?.[1];
  if (!image) {
    console.error(`No "image:" line for ${service} found in ${composeFile}`);
    process.exit(1);
  }
  return image;
};

// The same settings as the compose file, which CI uses.
const services = [
  {
    name: "Redis",
    container: "ponghub-redis",
    image: imageOf("redis"),
    port: 6379,
    args: ["--tmpfs", "/data"],
    command: ["redis-server", "--appendonly", "yes"],
  },
  {
    name: "Postgres",
    container: "ponghub-postgres",
    image: imageOf("postgres"),
    port: 5432,
    args: ["--tmpfs", "/var/lib/postgresql", "-e", "POSTGRES_USER=ponghub", "-e", "POSTGRES_PASSWORD=ponghub"],
    command: [],
    // Postgres takes a few seconds to start; `pnpm dev` right after must find it ready.
    ready: ["pg_isready", "-h", "127.0.0.1", "-U", "ponghub"],
  },
];

const runtime = ["podman", "docker"].find(
  (cmd) => spawnSync(cmd, ["--version"], { stdio: "ignore" }).status === 0,
);
if (!runtime) {
  console.error("Neither podman nor docker is installed.");
  process.exit(1);
}

const run = (...args) => spawnSync(runtime, args, { stdio: "inherit" }).status === 0;
const exists = (container) =>
  execFileSync(runtime, ["ps", "-a", "--filter", `name=^${container}$`, "--format", "{{.Image}}"])
    .toString()
    .trim();

const waitUntilReady = (container, check) => {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (spawnSync(runtime, ["exec", container, ...check], { stdio: "ignore" }).status === 0) return true;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500); // sleep 0.5s
  }
  return false;
};

const up = ({ name, container, image, port, args, command, ready }) => {
  const current = exists(container);
  if (current && current !== image && !current.endsWith(`/${image}`)) {
    // Pinned version changed since the container was created.
    console.log(`Replacing ${container} (${current}) with ${image}`);
    run("rm", "-f", container);
  }
  const ok = exists(container)
    ? run("start", container)
    : run("run", "-d", "--name", container, "-p", `${port}:${port}`, ...args, image, ...command);
  if (!ok) {
    console.error(`Could not start ${name}. Is something else already listening on port ${port}?`);
    process.exit(1);
  }
  if (ready && !waitUntilReady(container, ready)) {
    console.error(`${name} started but isn't answering after 30s (${runtime} logs ${container}).`);
    process.exit(1);
  }
  console.log(`${name} (${image}) running on localhost:${port} via ${runtime}`);
};

const command = process.argv[2];
if (command === "up") {
  services.forEach(up);
} else if (command === "down") {
  for (const { container } of services) run("rm", "-f", container);
} else {
  console.error("Usage: node scripts/local-redis.mjs up | down");
  process.exit(1);
}
