/** `fetch` says only "fetch failed" and keeps the reason in the cause. */
export function errorReason(error: Error) {
  const cause = error.cause as { code?: string; message?: string } | undefined;
  const detail = cause?.code ?? cause?.message;
  return detail ? `${error.message} (${detail})` : error.message;
}
