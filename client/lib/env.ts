function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const envLinePattern = (key: string) => new RegExp(`^${escapeRegExp(key)}\\s*=\\s*(.*)$`, "m");

function stripOptionalQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("\"") && trimmed.endsWith("\"")) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseQuotedValue(raw: string, quote: "\"" | "'"): string | null {
  let index = 1;
  while (index < raw.length) {
    const char = raw[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === quote) {
      return raw.slice(1, index);
    }
    index += 1;
  }
  return null;
}

export function extractEnvValue(contents: string, key: string): string | null {
  const match = contents.match(envLinePattern(key));
  if (!match) {
    return null;
  }

  const rawValue = match[1] ?? "";
  if (!rawValue.trim()) {
    return "";
  }

  const trimmed = rawValue.trim();
  if (trimmed.startsWith("\"") || trimmed.startsWith("'")) {
    const quote = trimmed[0] as "\"" | "'";
    const parsed = parseQuotedValue(trimmed, quote);
    return parsed ?? stripOptionalQuotes(trimmed);
  }

  const commentIndex = trimmed.search(/\s+#/);
  const withoutComment = commentIndex >= 0 ? trimmed.slice(0, commentIndex) : trimmed;
  return withoutComment.trim();
}
/**
 * The accounts database (Better Auth's Postgres, #351), or null when DATABASE_URL
 * is unset. Production has none until #350; nothing reads it there yet.
 * Locally `pnpm dev` and the e2e servers set it per worktree (scripts/worktree-env.mjs).
 */
export function databaseUrl(): string | null {
  return process.env.DATABASE_URL?.trim() || null;
}
