import "server-only";

export function parseIso(isoValue: string): Date {
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid ISO timestamp");
  }
  return parsed;
}
