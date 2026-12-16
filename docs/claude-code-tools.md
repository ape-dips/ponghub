# Claude Code plugins and MCP servers

The detail behind CLAUDE.md's Plugins & MCP Servers section.

## Active MCP Servers

| Server | What it provides |
|--------|-----------------|
| **Vercel MCP** (`mcp__plugin_vercel_vercel__*`) | Live access to Vercel projects, deployments, runtime logs, env var names, domains. Use to inspect production state without leaving the editor. |
| **GitHub MCP** (`mcp__plugin_github_github__*`) | PR creation/review, issue management, branch operations, commit history. |
| **Chrome DevTools MCP** (`mcp__plugin_chrome-devtools-mcp_chrome-devtools__*`) | Full browser automation — navigate pages, read DOM, execute JS, capture console errors and network requests. Use the `chrome-devtools-mcp:chrome-devtools` skill to load it. Do NOT use `mcp__claude-in-chrome__*` — the extension does not work reliably. |

## Vercel Plugin Skills

The Vercel plugin injects ecosystem knowledge automatically. Invoke explicitly when needed:

| Skill | When to use |
|-------|-------------|
| `vercel:nextjs` | App Router patterns, Server Components, Route Handlers, caching |
| `vercel:vercel-storage` | Upstash Redis / KV usage |
| `vercel:shadcn` | Component work in `components/ui/` |
| `chrome-devtools-mcp:chrome-devtools` | Visual gut-check after `pnpm dev` — browser automation via Chrome DevTools MCP |
| `vercel:verification` | Full end-to-end flow check (browser → API → Redis → response) |
| `vercel:deployments-cicd` | Deploy, promote, rollback on Vercel |
| `vercel:investigation-mode` | Systematic debugging: runtime logs → browser → deploy/env |

