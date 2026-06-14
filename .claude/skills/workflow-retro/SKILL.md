---
name: workflow-retro
description: Analyzes Claude agent transcript logs (JSONL files) to find wasted tokens and tool calls — repeated file reads, shell oscillation between Bash and PowerShell, ToolSearch re-fetches, dev server startup spirals, and any other patterns where agents spun in place. Produces a structured post-mortem. Use when the user asks about workflow efficiency, token waste, where agents wasted time or money, or wants a retrospective on a workflow or agent session.
---

# Workflow Retro

Parses agent transcript JSONL files and flags inefficiencies: redundant reads, shell oscillation, ToolSearch re-fetches, dev server startup loops, and similar patterns.

## Step 1 — Find the transcript directory

Session transcripts live at:
```
C:\Users\Aksel\.claude\projects\C--Users-Aksel-ponghub\<session-id>\
```

For a workflow run, subagent transcripts are under:
```
C:\Users\Aksel\.claude\projects\C--Users-Aksel-ponghub\<session-id>\subagents\workflows\<wf-id>\
```

Each agent has a file named `agent-<agentId>.jsonl`. The `journal.jsonl` maps agent IDs to labels.

Discover the latest session:
```powershell
Get-ChildItem "C:\Users\Aksel\.claude\projects\C--Users-Aksel-ponghub\" -Directory |
  Sort-Object LastWriteTime -Descending | Select-Object -First 3 -ExpandProperty FullName
```

## Step 2 — Run the analysis script

```powershell
python3 "C:\Users\Aksel\.claude\skills\workflow-retro\scripts\analyze.py" `
  --dir "C:\path\to\subagents\workflows\wf_XXXX"
```

Or analyze a single agent:
```powershell
python3 "C:\Users\Aksel\.claude\skills\workflow-retro\scripts\analyze.py" `
  --file "C:\path\to\agent-XXXX.jsonl" --label "my-agent"
```

## Step 3 — Interpret the output

The script reports per agent:
- **File read count** — files read >1× are flagged with counts
- **Shell calls** — Bash/PowerShell breakdown; alternating sequences are flagged as oscillation
- **ToolSearch calls** — >1 per agent is flagged (schema re-fetch waste)
- **Dev server loop** — 3+ consecutive shell commands containing `dev` / `sleep` / `port` flagged as startup spiral
- **Token summary** — input/output tokens per agent where available

## Step 4 — Write the post-mortem

Create `docs/workflow-retrospective-YYYY-MM-DD.md` with sections:
- What the workflow did (one paragraph)
- One H2 section per issue found: what happened, root cause, fix
- Summary table: issue | agents affected | wasted calls | fix
- What worked well

See [EXAMPLES.md](EXAMPLES.md) for a complete post-mortem example.

## Quick flags to look for manually

If you're skimming without the script:
- Same filename appears in Read calls more than twice → missed pre-fetch
- `Bash` call immediately followed by `PowerShell` with same command → shell oscillation
- `ToolSearch` appearing mid-session (not just at start) → schema slipped from context
- 5+ consecutive shell calls containing `dev` or `sleep` → dev server startup spiral
- Path containing `.claire` instead of `.claude` → typo in generated path
