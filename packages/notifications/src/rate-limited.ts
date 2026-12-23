/** A provider's answer to a request it turned away for sending too fast (HTTP 429). */
export type RateLimited = { retryAfterMs: number };

export const MAX_RETRY_AFTER_MS = 3600_000;

export const isRateLimited = (
  answer: boolean | RateLimited,
): answer is RateLimited => typeof answer === 'object' && answer !== null;

/** Reads a provider 429's retry delay from a JSON `retry_after` (seconds) or header. */
export async function rateLimited(
  response: Response,
): Promise<RateLimited | null> {
  if (response.status !== 429) return null;
  let seconds = Number(response.headers.get('retry-after'));
  try {
    const body = (await response.clone().json()) as {
      retry_after?: unknown;
      parameters?: { retry_after?: unknown };
    };
    const value = body?.parameters?.retry_after ?? body?.retry_after;
    if (typeof value === 'number') seconds = value;
  } catch {
    // Bodies are never logged; a missing delay falls back below.
  }
  const ms = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 5000;
  return { retryAfterMs: Math.min(MAX_RETRY_AFTER_MS, Math.ceil(ms)) };
}
