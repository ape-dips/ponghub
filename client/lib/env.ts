export type ParsedEnvValue = {
  key: string;
  value: string;
};

const envLinePattern = (key: string) => new RegExp(`^${key}\\s*=\\s*(.*)$`, "m");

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
    return stripOptionalQuotes(trimmed);
  }

  const commentIndex = trimmed.search(/\s+#/);
  const withoutComment = commentIndex >= 0 ? trimmed.slice(0, commentIndex) : trimmed;
  return withoutComment.trim();
}