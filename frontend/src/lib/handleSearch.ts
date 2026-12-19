'use client';

import { adaHandlesEnabled } from './adaHandleSwitch';

/** Explicit `$handle` recognition for the DRep directory search. Ordinary
 * text (names, DRep IDs) never takes this path. */

const HANDLE_NAME = '[a-z0-9_.-]{1,15}';
const SUBHANDLE_NAME = '[a-z0-9_.-]{1,28}@[a-z0-9_.-]{1,15}';
const HANDLE_INPUT = new RegExp(`^\\$?(?:${HANDLE_NAME}|${SUBHANDLE_NAME})$`);

export function isExplicitHandleQuery(query: string): boolean {
  const trimmed = query.trim();
  if (!adaHandlesEnabled() || !trimmed.startsWith('$') || trimmed === '$')
    return false;
  const body = trimmed.slice(1);
  if (
    !body ||
    body.length > 28 ||
    body === '.' ||
    body === '..' ||
    body !== body.toLowerCase()
  )
    return false;
  return HANDLE_INPUT.test(trimmed);
}

/** Display form of a resolved explicit query: always with the `$`. */
export function displayHandleQuery(query: string): string {
  const trimmed = query.trim();
  return trimmed.startsWith('$') ? trimmed : `$${trimmed}`;
}

/** Name to send to GET /handles/resolve/:name (the route strips one `$`). */
export function resolveHandleParam(query: string): string {
  return displayHandleQuery(query).slice(1).toLowerCase();
}
