// Shared by the visual-regression config, server launcher and specs.
import { currentWorktreeEnv } from "../../scripts/worktree-env.mjs";

export { VISUAL_NOW } from "./clock.mjs";

/** Own Redis namespace, so e2e writes never change what's under the screenshots. */
export const VISUAL_KEY_PREFIX = `${currentWorktreeEnv().keyPrefix}visual:`;

/** Own port, outside the 3100–3899 worktree range, so it never collides with a dev server. */
export const VISUAL_PORT = Number(process.env.VISUAL_PORT ?? currentWorktreeEnv().port + 2000);
