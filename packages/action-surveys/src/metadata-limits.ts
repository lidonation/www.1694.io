// Operational fetch limits. #302 can reuse these when enforcing upload limits.
export const METADATA_MAX_BYTES = 1024 * 1024;
export const METADATA_URL_MAX_BYTES = 128;
export const METADATA_FETCH_TIMEOUT_MS = 10000;
export const METADATA_MAX_REDIRECTS = 3;
export const METADATA_RATE_MAX_ATTEMPTS = 10;
export const METADATA_RATE_WINDOW_MS = 60000;
