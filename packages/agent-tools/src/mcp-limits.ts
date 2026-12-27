/** Limits of the public MCP server, which the page about it also states. */

/** A short window, so a client cannot send a minute's worth at once. */
export const MCP_WINDOW_MS = 10_000;
export const MCP_REQUESTS_PER_WINDOW = 20;

/** A tool may read several routes in turn; each read has its own, shorter limit. */
export const MCP_CALL_TIMEOUT_MS = 20_000;
