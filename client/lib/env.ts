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