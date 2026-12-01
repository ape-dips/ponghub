/**
 * The message to show for a failed API response. The /backend routes answer
 * `{ "error": "…" }`; anything else non-empty is shown as it is, and an empty
 * body falls back to `fallback` ("Could not …", design rubric §6).
 */
export async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  const raw = (await response.text().catch(() => "")).trim();
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      const error = (parsed as { error?: unknown }).error;
      return typeof error === "string" && error.trim() ? error.trim() : fallback;
    }
  } catch {
    // Not JSON: a plain-text body.
  }
  return raw;
}
