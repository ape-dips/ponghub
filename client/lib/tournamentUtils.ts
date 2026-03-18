/** Normalises scores that may be in the old flat format [p1, p2] or the new nested format [[p1, p2], ...] */
export function normalizeScores(scores: unknown): [number, number][] {
  if (!Array.isArray(scores) || scores.length === 0) return [];
  // Old format: first element is a number → [11, 9]
  if (typeof scores[0] === "number") return [[scores[0] as number, scores[1] as number]];
  // New format: [[11, 9], ...]
  return scores as [number, number][];
}
