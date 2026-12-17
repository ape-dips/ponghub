// `pnpm db:migrate`: this worktree's database (scripts/worktree-env.mjs), created
// if it's missing, then Better Auth's tables through its CLI. DATABASE_URL picks
// another database. `pnpm dev` and the e2e servers run the same steps themselves.
import { existsSync } from "node:fs";
import { prepareDatabase } from "./local-db.mjs";
import { currentWorktreeEnv } from "./worktree-env.mjs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const { databaseUrl } = currentWorktreeEnv();
if (!(await prepareDatabase(databaseUrl))) {
  console.error("Is Postgres running? (pnpm redis:up)");
  process.exit(1);
}
