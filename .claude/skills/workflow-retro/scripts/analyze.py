#!/usr/bin/env python3
"""
Workflow retro analyzer — parses Claude agent JSONL transcripts and flags
inefficiencies: redundant reads, shell oscillation, ToolSearch re-fetches,
dev server startup spirals, and path typos.

Usage:
  python3 analyze.py --dir <workflow-dir>      # analyze all agents in a workflow
  python3 analyze.py --file <agent.jsonl> --label <name>  # single agent
"""

import json
import os
import sys
import argparse
from collections import Counter, defaultdict


def parse_tool_calls(jsonl_path):
    """Return list of (tool_name, input_dict, tokens_in, tokens_out) from one agent file."""
    calls = []
    tokens_in = 0
    tokens_out = 0

    with open(jsonl_path, encoding="utf-8", errors="replace") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                d = json.loads(line)
            except json.JSONDecodeError:
                continue

            msg = d.get("message", {})
            if not isinstance(msg, dict):
                continue

            usage = msg.get("usage", {})
            if usage:
                tokens_in += usage.get("input_tokens", 0)
                tokens_out += usage.get("output_tokens", 0)

            if msg.get("role") != "assistant":
                continue

            content = msg.get("content", [])
            if not isinstance(content, list):
                continue

            for block in content:
                if not isinstance(block, dict):
                    continue
                if block.get("type") != "tool_use":
                    continue
                calls.append((block.get("name", "?"), block.get("input", {})))

    return calls, tokens_in, tokens_out


def normalize_path(p):
    """Extract just the filename from a path for dedup purposes."""
    return os.path.basename(str(p).replace("\\", "/"))


def analyze_agent(calls, label, file_size_kb):
    issues = []
    call_count = len(calls)

    # ── 1. Redundant file reads ───────────────────────────────────────────────
    read_files = [normalize_path(inp.get("file_path", "")) for name, inp in calls if name == "Read"]
    read_counts = Counter(read_files)
    dups = {f: c for f, c in read_counts.items() if c > 1 and f}
    if dups:
        wasted = sum(c - 1 for c in dups.values())
        issues.append({
            "type": "redundant_reads",
            "detail": dups,
            "wasted_calls": wasted,
            "description": f"Files read more than once: {dups}",
        })

    # ── 2. Shell oscillation (Bash then PowerShell or vice versa) ────────────
    shell_seq = [(name, inp.get("command", "")[:60]) for name, inp in calls if name in ("Bash", "PowerShell")]
    oscillations = 0
    for i in range(1, len(shell_seq)):
        prev_shell, prev_cmd = shell_seq[i - 1]
        curr_shell, curr_cmd = shell_seq[i]
        if prev_shell != curr_shell:
            # Check if commands look similar (share significant words)
            prev_words = set(prev_cmd.lower().split())
            curr_words = set(curr_cmd.lower().split())
            overlap = len(prev_words & curr_words)
            if overlap >= 2:
                oscillations += 1

    bash_count = sum(1 for name, _ in calls if name == "Bash")
    ps_count = sum(1 for name, _ in calls if name == "PowerShell")
    if oscillations > 0:
        issues.append({
            "type": "shell_oscillation",
            "detail": {"bash": bash_count, "powershell": ps_count, "oscillations": oscillations},
            "wasted_calls": oscillations,
            "description": f"Bash/PowerShell alternation detected {oscillations}× ({bash_count} Bash, {ps_count} PS)",
        })

    # ── 3. ToolSearch re-fetches ──────────────────────────────────────────────
    toolsearch_count = sum(1 for name, _ in calls if name == "ToolSearch")
    if toolsearch_count > 1:
        issues.append({
            "type": "toolsearch_refetch",
            "detail": {"count": toolsearch_count},
            "wasted_calls": toolsearch_count - 1,
            "description": f"ToolSearch called {toolsearch_count}× — schema slipped from context",
        })

    # ── 4. Dev server startup spiral ─────────────────────────────────────────
    shell_calls = [(name, inp.get("command", "").lower()) for name, inp in calls if name in ("Bash", "PowerShell")]
    dev_keywords = {"dev", "sleep", "port", "pnpm dev", "invoke-webrequest", "localhost"}
    dev_run = 0
    max_run = 0
    current_run = 0
    for _, cmd in shell_calls:
        if any(kw in cmd for kw in dev_keywords):
            current_run += 1
            max_run = max(max_run, current_run)
            dev_run += 1
        else:
            current_run = 0

    if max_run >= 4:
        issues.append({
            "type": "dev_server_spiral",
            "detail": {"dev_related_shell_calls": dev_run, "longest_consecutive_run": max_run},
            "wasted_calls": max(0, dev_run - 2),
            "description": f"Dev server startup spiral: {dev_run} shell calls related to dev/port/sleep (longest streak: {max_run})",
        })

    # ── 5. Path typos (.claire instead of .claude) ───────────────────────────
    typo_calls = []
    for name, inp in calls:
        cmd = str(inp)
        if ".claire" in cmd:
            typo_calls.append(name)
    if typo_calls:
        issues.append({
            "type": "path_typo",
            "detail": {"tool_calls": typo_calls},
            "wasted_calls": len(typo_calls),
            "description": f"'.claire' typo in path (should be .claude) in {len(typo_calls)} call(s)",
        })

    # ── Summary ───────────────────────────────────────────────────────────────
    tool_counts = Counter(name for name, _ in calls)
    total_wasted = sum(i["wasted_calls"] for i in issues)

    return {
        "label": label,
        "file_size_kb": file_size_kb,
        "total_calls": call_count,
        "tool_breakdown": dict(tool_counts),
        "issues": issues,
        "total_wasted_calls": total_wasted,
    }


def get_agent_labels(workflow_dir):
    """Read journal.jsonl to map agentId → label."""
    labels = {}
    journal = os.path.join(workflow_dir, "journal.jsonl")
    if not os.path.exists(journal):
        return labels
    with open(journal, encoding="utf-8", errors="replace") as f:
        for line in f:
            try:
                d = json.loads(line.strip())
                aid = d.get("agentId", "")
                label = d.get("label") or d.get("phase") or "unknown"
                if aid and aid not in labels:
                    labels[aid] = label
            except Exception:
                pass
    return labels


def print_report(results):
    print("\n" + "=" * 70)
    print("WORKFLOW RETRO REPORT")
    print("=" * 70)

    total_wasted = 0

    for r in sorted(results, key=lambda x: x["file_size_kb"], reverse=True):
        print(f"\n{'─' * 60}")
        print(f"AGENT: {r['label']}  [{r['file_size_kb']}KB | {r['total_calls']} tool calls]")
        print(f"  Breakdown: {r['tool_breakdown']}")

        if not r["issues"]:
            print("  ✓ No issues detected")
        else:
            print(f"  Issues ({r['total_wasted_calls']} estimated wasted calls):")
            for issue in r["issues"]:
                print(f"    [{issue['type']}] {issue['description']}")
            total_wasted += r["total_wasted_calls"]

    print(f"\n{'=' * 70}")
    print(f"TOTAL ESTIMATED WASTED CALLS: {total_wasted}")
    print("=" * 70)

    # Issue frequency table
    issue_types = Counter()
    for r in results:
        for issue in r["issues"]:
            issue_types[issue["type"]] += 1

    if issue_types:
        print("\nMost common issues:")
        for issue_type, count in issue_types.most_common():
            print(f"  {issue_type}: {count} agent(s) affected")


def main():
    parser = argparse.ArgumentParser(description="Analyze Claude agent JSONL transcripts")
    parser.add_argument("--dir", help="Workflow directory containing agent-*.jsonl files")
    parser.add_argument("--file", help="Single agent JSONL file")
    parser.add_argument("--label", default="agent", help="Label for single-file mode")
    args = parser.parse_args()

    results = []

    if args.file:
        size_kb = os.path.getsize(args.file) // 1024
        calls, tok_in, tok_out = parse_tool_calls(args.file)
        result = analyze_agent(calls, args.label, size_kb)
        result["tokens_in"] = tok_in
        result["tokens_out"] = tok_out
        results.append(result)

    elif args.dir:
        label_map = get_agent_labels(args.dir)
        for fname in os.listdir(args.dir):
            if not fname.startswith("agent-") or not fname.endswith(".jsonl"):
                continue
            fpath = os.path.join(args.dir, fname)
            agent_id = fname[len("agent-"):-len(".jsonl")]
            label = label_map.get(agent_id, agent_id[:12])
            size_kb = os.path.getsize(fpath) // 1024
            calls, tok_in, tok_out = parse_tool_calls(fpath)
            result = analyze_agent(calls, label, size_kb)
            result["tokens_in"] = tok_in
            result["tokens_out"] = tok_out
            results.append(result)

    else:
        print("Error: provide --dir or --file")
        sys.exit(1)

    print_report(results)


if __name__ == "__main__":
    main()
